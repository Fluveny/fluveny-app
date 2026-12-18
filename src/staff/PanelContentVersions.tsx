import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { Button, StatusBanner } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { ConfirmDialog, panelFocus, type Focusable } from './ConfirmDialog';
import {
  approveVersion,
  CONTENT_APPROVER_REQUIRED,
  DRAFT_CONFLICT,
  DRAFT_HAS_PROBLEMS,
  draftVersionsQueryKey,
  generateVersion,
  isDraftsDisabled,
  problemsOf,
  publishVersion,
  refreshDrafts,
  unitTitle,
  useDraftVersions,
  useUnitDraft,
  VERSION_NOT_APPROVED,
  type DraftProblem,
  type UnitDraft,
  type UnitVersionEntry,
} from './contentDrafts';
import { pointerSegments } from './editor/schema';
import { editorLayout, Problems } from './EditorProblems';
import { panelErrorFor, PUBLISH_INVALID_CONTENT, PUBLISH_UNSUPPORTED_TYPE } from './errors';
import {
  activityDraftPath,
  CANCEL_LABEL,
  styles as listStyles,
  unitContentPath,
  unitDraftPath,
  useMounted,
  versionPreviewPath,
  writeFailure,
} from './PanelContentDrafts';
import { isUnitContentProblem, problemsCount, RELOAD_LABEL } from './PanelContentUnit';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { PANEL_ROOT, STAFF_QUERY_KEY } from './paths';
import { createdLabel } from './preview';
import { useStaff } from './staff';

// Copy da página Versões (8.9). [ASSUMPTION: copy] A revisão de UX das telas do editor está
// pendente; a linha do não Aprovador é [ASSUMPTION: Q19] (quem aprova e publica).
export const VERSIONS_TITLE = 'Versões';
export const BACK_TO_UNIT_LABEL = 'VOLTAR À UNIDADE';
export const GENERATE_LABEL = 'GERAR VERSÃO';
export const APPROVE_LABEL = 'APROVAR';
export const PUBLISH_LABEL = 'PUBLICAR EM HOMOLOGAÇÃO';
export const PUBLISH_CANCEL_LABEL = CANCEL_LABEL;
export const VERSION_PREVIEW_LABEL = 'PRÉVIA';
export const SHOW_HASH_LABEL = 'VER HASH';
export const HIDE_HASH_LABEL = 'ESCONDER HASH';
export const COPY_HASH_LABEL = 'COPIAR';
export const HASH_COPIED = 'Hash copiado.';
export const HASH_COPY_FAILED = 'Não foi possível copiar. Selecione o hash e copie.';
export const GENERATED = 'Versão gerada.';
/** A geração que caiu numa versão que já existia: o hash curto dela. */
export const alreadyExists = (hash: string) => `Esta versão já existe: ${hash}.`;
export const GENERATED_LIST_STALE = 'Versão gerada, mas a lista não atualizou.';
/** O 422 sem nenhuma pendência legível: a tela da Unidade mostra as do rascunho relido. */
export const PROBLEMS_UNREADABLE_LINK = 'ABRIR A UNIDADE';
export const APPROVED = 'Versão aprovada.';
export const PUBLISHED = 'Versão publicada em homologação.';
export const DRAFT_CHANGED = 'O rascunho mudou.';
export const RELOAD_FAILED = 'Não foi possível recarregar o rascunho.';
export const NOT_APPROVER = 'Só um Aprovador de conteúdo aprova e publica.';
export const NO_VERSIONS = 'Nenhuma versão ainda. Gere a primeira com GERAR VERSÃO.';
export const AWAITING_APPROVAL = 'Aguardando aprovação';
export const PUBLISHED_TAG = 'Publicada em homologação';
export const REPOSITORY_JOB = 'Job do repositório';
export const VERSIONS_LIST_LABEL = 'Versões da Unidade';
export const GENERATE_PROBLEMS_TITLE = 'Pendências que impedem a versão';
export const GENERATE_PROBLEMS_LABEL = 'Pendências da geração da versão';
export const PUBLISH_TITLE = 'Publicar em homologação?';
/** O texto da confirmação de publicar (a spec). */
export const publishBody = (hash: string) => `A versão ${hash} passa a ser a que os alunos de homologação veem.`;
/** "Aprovada por Ana em 17/12/2026 14:32"; sem nome, "Aprovada em …". */
export const approvedBy = (name: string | null, at: string) =>
  name ? `Aprovada por ${name} em ${createdLabel(at)}` : `Aprovada em ${createdLabel(at)}`;
/** O contador de pendências, que leva à tela da Unidade, no leitor de tela. */
export const problemsLinkLabel = (count: number) => `${problemsCount(count)}. Abrir a Unidade para corrigir.`;
/** O rótulo do leitor de uma pendência da geração: a mensagem e para onde o link leva. */
export const generateProblemLabel = (message: string, target: string) => `${message} Abrir ${target}.`;
/** A linha de uma versão no leitor de tela. */
export const versionRowLabel = (hash: string) => `Versão ${hash}`;

const hexOf = (versionId: string) => (versionId.startsWith('sha256:') ? versionId.slice('sha256:'.length) : versionId);

/** O hash curto: os 12 primeiros caracteres depois de `sha256:` (sem o prefixo, o começo do id). */
export function shortVersionHash(versionId: string): string {
  return hexOf(versionId).slice(0, 12);
}

/**
 * Os hashes curtos de uma lista: 12 caracteres, mais quantos forem precisos para nenhum prefixo
 * repetir dentro da lista (o rótulo, o leitor de tela e a confirmação de publicar).
 */
export function shortHashes(ids: readonly string[]): Map<string, string> {
  const hexes = ids.map(hexOf);
  let length = 12;
  const longest = Math.max(0, ...hexes.map((hex) => hex.length));
  while (length < longest && new Set(hexes.map((hex) => hex.slice(0, length))).size < new Set(hexes).size) length += 1;
  return new Map(ids.map((id, index) => [id, (hexes[index] ?? '').slice(0, length)]));
}

/** O autor da versão: o nome, o id sem nome, ou "Job do repositório" sem `createdBy` (job antigo). */
export function authorOf(entry: UnitVersionEntry): string {
  const author = entry.createdBy ?? null;
  if (!author) return REPOSITORY_JOB;
  return author.name?.trim() || author.id;
}

/** Uma pendência da geração com o destino do link: a Atividade, as Expressões e Badges ou a Unidade. */
type GenerateProblem = DraftProblem & { target: 'activity' | 'unitContent' | 'unit'; activityKey?: string };

/** Para onde cada pendência leva, pelo arquivo e pelo ponteiro (como a tela da Unidade e o editor). */
export function generateProblems(problems: readonly DraftProblem[], draft: UnitDraft | undefined, unitKey: string) {
  return problems.map((problem): GenerateProblem => {
    if (isUnitContentProblem(problem, unitKey)) return { ...problem, target: 'unitContent' };
    // A `key` da pendência, quando vem, é a da Atividade: vale antes do índice do ponteiro.
    const byKey = problem.key
      ? draft?.stages.flatMap((entry) => entry.activities).find((entry) => entry.activityKey === problem.key)
      : undefined;
    if (byKey) return { ...problem, target: 'activity', activityKey: byKey.activityKey };
    const stage = draft?.stages.find((entry) =>
      problem.file.endsWith(`units/${unitKey}/stages/${entry.stageKey}.json`),
    );
    const [first, index] = pointerSegments(problem.pointer);
    const activity =
      stage && first === 'activities' && index !== undefined ? stage.activities[Number(index)] : undefined;
    return activity
      ? { ...problem, target: 'activity', activityKey: activity.activityKey }
      : { ...problem, target: 'unit' };
  });
}

const TARGET_NAMES = { activity: 'a Atividade', unitContent: 'as Expressões e Badges', unit: 'a Unidade' } as const;

type Failure = { code: string; action: 'generate' | 'approve' | 'publish' };

/** O texto da falha pela ação: os 422 de Tipo não suportado e de conteúdo inválido têm a explicação da publicação. */
function actionFailureText({ code, action }: Failure): string {
  if (action === 'publish' && code === 'UNSUPPORTED_ACTIVITY_TYPE') return PUBLISH_UNSUPPORTED_TYPE;
  if (action === 'publish' && code === 'INVALID_CONTENT') return PUBLISH_INVALID_CONTENT;
  return panelErrorFor(code);
}

const PREVIEW_QUERY_KEY = ['staff', 'preview'] as const;

/**
 * A página Versões da Unidade (8.9, FR-30, FR-32, UJ-3): GERAR VERSÃO do rascunho lido (a revisão
 * da Unidade e o `draftToken`), desabilitado com pendências; a lista das versões (hash curto, autor,
 * data, aprovação, publicada) com a PRÉVIA de cada uma (a rota da 4.4); e, só para o Aprovador de
 * conteúdo (`contentApprover` de `staff/me`), APROVAR e PUBLICAR EM HOMOLOGAÇÃO, este com confirmação.
 */
export function ContentVersions({ unitKey }: { unitKey: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const staff = useStaff();
  const draft = useUnitDraft(unitKey);
  const versions = useDraftVersions(unitKey);
  const mounted = useMounted();
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [listStale, setListStale] = useState(false);
  // O 422 sem pendência legível: GERAR fica desabilitado até o rascunho ser relido (o carimbo muda).
  const [unreadableAt, setUnreadableAt] = useState<number | null>(null);
  const [problems, setProblems] = useState<readonly DraftProblem[] | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadFailure, setReloadFailure] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [publishTarget, setPublishTarget] = useState<UnitVersionEntry | null>(null);
  const [origin, setOrigin] = useState<Focusable | null>(null);
  const inFlight = useRef(false);

  // `staff/me` carregando: nem a linha do não Aprovador nem as ações; falhando: o erro, sem as ações.
  const approver = staff.data?.contentApprover === true;
  const notApprover = staff.data != null && !approver;
  const back = () => router.replace(unitDraftPath(unitKey));

  const clearMessages = () => {
    setNotice(null);
    setFailure(null);
    setProblems(null);
    setListStale(false);
    setUnreadableAt(null);
  };

  const generate = async (current: UnitDraft) => {
    if (inFlight.current || conflict) return;
    inFlight.current = true;
    setGenerating(true);
    clearMessages();
    setHighlight(null);
    try {
      const result = await generateVersion(unitKey, current);
      // A Prévia (4.4) lê as versões da Unidade: a nova entra no seletor.
      void client.invalidateQueries({ queryKey: PREVIEW_QUERY_KEY });
      const refetched = await versions.refetch();
      if (!mounted.current) return;
      setHighlight(result.versionId);
      if (refetched.isError) setListStale(true);
      const ids = (refetched.data ?? []).map((entry) => entry.versionId);
      const hash = shortHashes(ids.includes(result.versionId) ? ids : [...ids, result.versionId]).get(result.versionId);
      setNotice(result.created ? GENERATED : alreadyExists(hash ?? shortVersionHash(result.versionId)));
    } catch (error) {
      const code = writeFailure(error);
      if (!mounted.current || !code) return;
      if (code === DRAFT_CONFLICT) setConflict(true);
      else if (code === DRAFT_HAS_PROBLEMS) {
        const read = problemsOf(error);
        setProblems(read);
        // As pendências do contador vêm do rascunho relido; sem nenhuma legível, a Unidade relê.
        if (read.length > 0) void refreshDrafts(client);
        else setUnreadableAt(draft.dataUpdatedAt);
      } else setFailure({ code, action: 'generate' });
    } finally {
      inFlight.current = false;
      if (mounted.current) setGenerating(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    setReloadFailure(null);
    const [d, v] = await Promise.all([draft.refetch(), versions.refetch()]);
    if (!mounted.current) return;
    setReloading(false);
    const failed = d.isError ? d.error : v.isError ? v.error : null;
    if (failed) {
      setReloadFailure(failed instanceof ApiError ? failed.code : UNKNOWN_ERROR);
      return;
    }
    void refreshDrafts(client);
    setConflict(false);
  };

  /** A falha de aprovar ou publicar: o texto e, conforme o código, a sessão ou a lista relida. */
  const actionFailed = (error: unknown, action: Failure['action']) => {
    const code = writeFailure(error);
    if (!mounted.current || !code) return;
    setFailure({ code, action });
    // A marca saiu: `staff/me` relido esconde APROVAR e PUBLICAR.
    if (code === CONTENT_APPROVER_REQUIRED) void client.invalidateQueries({ queryKey: STAFF_QUERY_KEY });
    if (code === VERSION_NOT_APPROVED || (error instanceof ApiError && error.status === 404)) {
      void client.invalidateQueries({ queryKey: draftVersionsQueryKey(unitKey) });
    }
  };

  const approve = async (entry: UnitVersionEntry) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setActing(entry.versionId);
    clearMessages();
    try {
      const approval = await approveVersion(unitKey, entry.versionId);
      client.setQueryData<UnitVersionEntry[]>(draftVersionsQueryKey(unitKey), (list) =>
        list?.map((other) => (other.versionId === entry.versionId ? { ...other, approval } : other)),
      );
      void client.invalidateQueries({ queryKey: draftVersionsQueryKey(unitKey) });
      if (mounted.current) setNotice(APPROVED);
    } catch (error) {
      actionFailed(error, 'approve');
    } finally {
      inFlight.current = false;
      if (mounted.current) setActing(null);
    }
  };

  const publish = async () => {
    const entry = publishTarget;
    if (!entry || inFlight.current) return;
    inFlight.current = true;
    setActing(entry.versionId);
    clearMessages();
    try {
      await publishVersion(unitKey, entry.versionId);
      // A Prévia abre a publicada por padrão: relê as versões dela.
      void client.invalidateQueries({ queryKey: PREVIEW_QUERY_KEY });
      await client.invalidateQueries({ queryKey: draftVersionsQueryKey(unitKey) });
      if (mounted.current) setNotice(PUBLISHED);
    } catch (error) {
      actionFailed(error, 'publish');
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setActing(null);
        setPublishTarget(null);
      }
    }
  };

  if (draft.data === undefined || versions.data === undefined) {
    const failed = draft.data === undefined ? draft : versions;
    if (failed.isError) {
      if (isDraftsDisabled(failed.error)) return <Redirect href={PANEL_ROOT} />;
      const code = failed.error instanceof ApiError ? failed.error.code : UNKNOWN_ERROR;
      return (
        <View style={listStyles.status} testID="content-versions-error">
          <Text style={listStyles.failure} accessibilityRole="alert">
            {panelErrorFor(code)}
          </Text>
          <View style={listStyles.actions}>
            {code === 'DRAFT_NOT_FOUND' ? null : (
              <Button label={RETRY_LABEL} small onPress={() => void failed.refetch()} testID="content-versions-retry" />
            )}
            <Button label={BACK_TO_UNIT_LABEL} variant="ghost" small onPress={back} testID="content-versions-back" />
          </View>
        </View>
      );
    }
    return (
      <View style={listStyles.status} testID="content-versions-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }

  const current = draft.data;
  const pending = current.problems.length;
  const list = versions.data;
  const linked = problems ? generateProblems(problems, current, unitKey) : [];
  const unreadable = unreadableAt !== null && draft.dataUpdatedAt === unreadableAt;
  const hashes = shortHashes(list.map((entry) => entry.versionId));
  const hashOf = (versionId: string) => hashes.get(versionId) ?? shortVersionHash(versionId);

  return (
    <View style={listStyles.page} testID="content-versions">
      <View style={editorLayout.header}>
        <Text style={editorLayout.heading} accessibilityRole="header" testID="content-versions-title">
          {VERSIONS_TITLE}
        </Text>
        <Text style={listStyles.key}>{`${unitTitle(unitKey, current.unit)} · ${unitKey}`}</Text>
      </View>
      {conflict ? (
        <StatusBanner
          tone="notice"
          text={DRAFT_CHANGED}
          action={{ label: RELOAD_LABEL, onPress: () => void reload(), busy: reloading }}
          testID="content-versions-conflict"
        />
      ) : null}
      {conflict && reloadFailure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-versions-reload-failure">
          {`${RELOAD_FAILED} ${panelErrorFor(reloadFailure)}`}
        </Text>
      ) : null}
      <View style={editorLayout.toolbar}>
        <Button label={BACK_TO_UNIT_LABEL} variant="ghost" small onPress={back} testID="content-versions-back" />
        <Button
          label={GENERATE_LABEL}
          small
          busy={generating}
          disabled={pending > 0 || conflict || unreadable || acting !== null}
          onPress={() => void generate(current)}
          testID="content-versions-generate"
        />
        {pending > 0 ? (
          <Pressable
            {...focusRingProps()}
            accessibilityRole="link"
            accessibilityLabel={problemsLinkLabel(pending)}
            onPress={back}
            style={local.problemsLink}
            testID="content-versions-problems"
          >
            <Text style={local.problemsText}>{problemsCount(pending)}</Text>
          </Pressable>
        ) : null}
      </View>
      {notice ? <StatusBanner tone="notice" text={notice} testID="content-versions-notice" /> : null}
      {listStale ? (
        <StatusBanner
          tone="notice"
          text={GENERATED_LIST_STALE}
          action={{
            label: RETRY_LABEL,
            busy: versions.isFetching,
            onPress: () =>
              void versions.refetch().then((result) => {
                if (mounted.current && !result.isError) setListStale(false);
              }),
          }}
          testID="content-versions-list-stale"
        />
      ) : null}
      {failure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-versions-failure">
          {actionFailureText(failure)}
        </Text>
      ) : null}
      {problems ? (
        <View testID="content-versions-generate-problems">
          <Text style={listStyles.failure} accessibilityRole="alert">
            {panelErrorFor(DRAFT_HAS_PROBLEMS)}
          </Text>
          {linked.length === 0 ? (
            <View style={listStyles.actions}>
              <Button
                label={PROBLEMS_UNREADABLE_LINK}
                variant="ghost"
                small
                onPress={back}
                testID="content-versions-open-unit"
              />
            </View>
          ) : null}
          <Problems
            problems={linked}
            onOpen={(problem) =>
              router.push(
                problem.target === 'activity' && problem.activityKey
                  ? activityDraftPath(unitKey, problem.activityKey)
                  : problem.target === 'unitContent'
                    ? unitContentPath(unitKey)
                    : unitDraftPath(unitKey),
              )
            }
            labelOf={() => null}
            linkLabel={(problem) => generateProblemLabel(problem.message, TARGET_NAMES[problem.target])}
            detail={(problem) => problem.key ?? (problem.file || null)}
            title={GENERATE_PROBLEMS_TITLE}
            prefix="content-versions-generate"
            listLabel={GENERATE_PROBLEMS_LABEL}
          />
        </View>
      ) : null}
      {notApprover ? (
        <Text style={listStyles.muted} testID="content-versions-not-approver">
          {NOT_APPROVER}
        </Text>
      ) : null}
      {staff.isError ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-versions-staff-error">
          {panelErrorFor(staff.error instanceof ApiError ? staff.error.code : UNKNOWN_ERROR)}
        </Text>
      ) : null}
      {list.length === 0 ? (
        <Text style={listStyles.muted} testID="content-versions-empty">
          {NO_VERSIONS}
        </Text>
      ) : (
        <View role="list" aria-label={VERSIONS_LIST_LABEL} style={local.list} testID="content-versions-list">
          {list.map((entry) => (
            <VersionRow
              key={entry.versionId}
              entry={entry}
              hash={hashOf(entry.versionId)}
              highlighted={entry.versionId === highlight}
              approver={approver}
              busy={acting === entry.versionId}
              locked={acting !== null || generating}
              onApprove={() => void approve(entry)}
              onPublish={() => {
                setOrigin(panelFocus.current());
                clearMessages();
                setPublishTarget(entry);
              }}
              onPreview={() => router.push(versionPreviewPath(unitKey, entry.versionId))}
            />
          ))}
        </View>
      )}
      <ConfirmDialog
        open={publishTarget !== null}
        title={PUBLISH_TITLE}
        body={publishTarget ? publishBody(hashOf(publishTarget.versionId)) : ''}
        confirmLabel={PUBLISH_LABEL}
        cancelLabel={PUBLISH_CANCEL_LABEL}
        busy={publishTarget !== null && acting === publishTarget.versionId}
        onConfirm={() => void publish()}
        onCancel={() => setPublishTarget(null)}
        returnFocus={origin}
        testID="content-versions-publish-dialog"
      />
    </View>
  );
}

/** Uma versão da lista: hash curto (o completo no detalhe), autor, data, selos e ações. */
function VersionRow({
  entry,
  hash,
  highlighted,
  approver,
  busy,
  locked,
  onApprove,
  onPublish,
  onPreview,
}: {
  entry: UnitVersionEntry;
  hash: string;
  highlighted: boolean;
  approver: boolean;
  busy: boolean;
  locked: boolean;
  onApprove: () => void;
  onPublish: () => void;
  onPreview: () => void;
}) {
  const [showHash, setShowHash] = useState(false);
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  const approval = entry.approval ?? null;
  const id = entry.versionId;

  const copyHash = async () => {
    try {
      const clipboard = (globalThis as { navigator?: { clipboard?: { writeText?: (text: string) => Promise<void> } } })
        .navigator?.clipboard;
      if (!clipboard?.writeText) throw new Error('sem a área de transferência');
      await clipboard.writeText(id);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  return (
    <View
      role="listitem"
      aria-label={versionRowLabel(hash)}
      accessibilityState={{ selected: highlighted }}
      style={[local.row, highlighted ? local.highlighted : null]}
      testID={`content-version-${id}`}
    >
      <View style={local.rowHead}>
        <Text style={local.hash} testID={`content-version-hash-${id}`}>
          {hash}
        </Text>
        <Text style={listStyles.text}>{authorOf(entry)}</Text>
        <Text style={listStyles.muted}>{entry.createdAt ? createdLabel(entry.createdAt) : '—'}</Text>
      </View>
      <View style={local.tags}>
        <Text
          style={[local.tag, approval ? local.tagApproved : local.tagWaiting]}
          testID={`content-version-approval-${id}`}
        >
          {approval ? approvedBy(approval.approvedBy.name ?? null, approval.approvedAt) : AWAITING_APPROVAL}
        </Text>
        {entry.published ? (
          <Text style={[local.tag, local.tagPublished]} testID={`content-version-published-${id}`}>
            {PUBLISHED_TAG}
          </Text>
        ) : null}
      </View>
      <View style={local.actions}>
        <Button
          label={VERSION_PREVIEW_LABEL}
          variant="ghost"
          small
          accessibilityLabel={`${VERSION_PREVIEW_LABEL} da versão ${hash}`}
          onPress={onPreview}
          testID={`content-version-preview-${id}`}
        />
        <Button
          label={showHash ? HIDE_HASH_LABEL : SHOW_HASH_LABEL}
          variant="ghost"
          small
          accessibilityLabel={`${showHash ? HIDE_HASH_LABEL : SHOW_HASH_LABEL} da versão ${hash}`}
          onPress={() => {
            setCopy(null);
            setShowHash((value) => !value);
          }}
          testID={`content-version-hash-toggle-${id}`}
        />
        {approver && !approval ? (
          <Button
            label={APPROVE_LABEL}
            small
            busy={busy}
            disabled={locked && !busy}
            accessibilityLabel={`${APPROVE_LABEL} a versão ${hash}`}
            onPress={onApprove}
            testID={`content-version-approve-${id}`}
          />
        ) : null}
        {approver && approval && !entry.published ? (
          <Button
            label={PUBLISH_LABEL}
            small
            busy={busy}
            disabled={locked && !busy}
            accessibilityLabel={`${PUBLISH_LABEL} a versão ${hash}`}
            onPress={onPublish}
            testID={`content-version-publish-${id}`}
          />
        ) : null}
      </View>
      {showHash ? (
        <View style={local.detail} testID={`content-version-detail-${id}`}>
          <Text selectable style={local.fullHash} testID={`content-version-full-${id}`}>
            {id}
          </Text>
          <Button
            label={COPY_HASH_LABEL}
            variant="ghost"
            small
            accessibilityLabel={`${COPY_HASH_LABEL} o hash da versão ${hash}`}
            onPress={() => void copyHash()}
            testID={`content-version-copy-${id}`}
          />
          {copy ? (
            <Text
              style={copy === 'copied' ? listStyles.muted : listStyles.failure}
              accessibilityLiveRegion="polite"
              testID={`content-version-copy-status-${id}`}
            >
              {copy === 'copied' ? HASH_COPIED : HASH_COPY_FAILED}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A página `/painel/conteudo/<unitKey>/versoes`: o layout do Painel com as Versões da Unidade. */
export function PanelContentVersions() {
  const { unitKey } = useLocalSearchParams<{ unitKey?: string }>();
  return (
    <PanelShell area="conteudo">
      {typeof unitKey === 'string' && unitKey ? (
        <ContentVersions key={unitKey} unitKey={unitKey} />
      ) : (
        <Redirect href="/painel/conteudo" />
      )}
    </PanelShell>
  );
}

const local = StyleSheet.create({
  list: { gap: spacing[3] },
  row: {
    gap: spacing[3],
    padding: spacing[4],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  highlighted: { borderColor: color.blue, backgroundColor: color.blueLt },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[4] },
  hash: { ...typography.item, color: color.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  tag: {
    ...typography.meta,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
    borderRadius: rounded.sm,
    overflow: 'hidden',
  },
  tagWaiting: { backgroundColor: color.goldLt, color: color.goldText },
  tagApproved: { backgroundColor: color.tealLt, color: color.ink },
  tagPublished: { backgroundColor: color.blueMd, color: color.blueDk },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  detail: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  fullHash: { ...typography.caption, color: color.ink },
  problemsLink: { minHeight: size.touchMin, justifyContent: 'center', borderRadius: rounded.sm },
  problemsText: { ...typography.bodyStrong, color: color.redDk, textDecorationLine: 'underline' },
});
