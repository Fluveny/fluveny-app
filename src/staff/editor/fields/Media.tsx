import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../../api/client';
import { UNKNOWN_ERROR } from '../../../api/errors';
import { MediaImage } from '../../../media/registry';
import { RemoteMediaProvider } from '../../../media/remote';
import { captureError } from '../../../observability/sentry';
import { Button, StatusBanner, TextField } from '../../../ui';
import { focusRingProps } from '../../../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../../../ui/tokens';
import type { Focusable } from '../../ConfirmDialog';
import {
  DRAFT_CONFLICT,
  IMAGE_ALT_MAX,
  IMAGE_PREFIX_MAX,
  IMAGE_TYPES,
  imageAltOk,
  imageFileProblem,
  imagePrefixOk,
  type MediaEntry,
} from '../../contentDrafts';
import { panelErrorFor } from '../../errors';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId, propertiesOf, type SchemaNode } from '../schema';
import { warnUnknownAnnotation } from '../tolerance';
import { FilePicker, type PickedFile } from './FilePicker';
import { missingKeyLabel } from './KeyRef';
import { fieldStyles } from './styles';

// Copy do campo de mídia (8.4, envio desde a 8.6). [ASSUMPTION: copy]
/** Catálogo vazio. */
export const MEDIA_EMPTY = 'O catálogo de mídia desta Unidade está vazio. Envie uma imagem.';
export const MEDIA_UPLOAD_LABEL = 'ENVIAR IMAGEM';
export const MEDIA_FILE_LABEL = 'Arquivo (PNG ou JPEG, até 1 MB)';
export const MEDIA_ALT_LABEL = 'Texto alternativo (em inglês)';
export const MEDIA_ALT_HINT = `O que o leitor de tela anuncia. Até ${IMAGE_ALT_MAX} caracteres.`;
export const MEDIA_PREFIX_LABEL = 'Começo da chave (opcional)';
export const MEDIA_PREFIX_HINT =
  'Letras minúsculas, números e hífens, como "person". Sem ele, a chave começa com "image".';
export const MEDIA_PREFIX_INVALID = `Use letras minúsculas, números e hífens, até ${IMAGE_PREFIX_MAX} caracteres.`;
export const MEDIA_SEND_LABEL = 'ENVIAR';
export const MEDIA_CANCEL_LABEL = 'CANCELAR';
export const MEDIA_RELOAD_LABEL = 'RECARREGAR';
export const MEDIA_ALT_TOO_LONG = `O texto alternativo passa de ${IMAGE_ALT_MAX} caracteres.`;
export const MEDIA_RELOAD_FAILED = 'Não deu para recarregar a Unidade.';
export const MEDIA_CONFLICT = 'Outra pessoa mudou esta Unidade enquanto você enviava. Recarregue e envie de novo.';
export const MEDIA_FORM_TITLE = 'Enviar imagem';
/** O envio deu certo: a imagem nova já está escolhida no campo. */
export const mediaUploaded = (mediaKey: string) => `Imagem enviada: ${mediaKey}. Ela já está escolhida neste campo.`;
/** De onde vem a imagem, no rótulo da opção. */
export const MEDIA_SOURCE_LABELS: Readonly<Record<string, string>> = { bundled: 'no App', remote: 'enviada' };
/** O rótulo da opção no leitor de tela: a chave e de onde vem. */
export const mediaOptionLabel = (mediaKey: string, entry: MediaEntry | undefined) =>
  entry ? `${mediaKey}, ${MEDIA_SOURCE_LABELS[entry.source] ?? entry.source}` : missingKeyLabel(mediaKey);

/** O nome pt-BR de cada `kind` do catálogo (8.7). */
export const MEDIA_KIND_NAMES: Readonly<Record<string, string>> = { image: 'imagem', video: 'vídeo', audio: 'áudio' };
/** O valor gravado de um `kind` fora do `mediaKinds` (a arte do Badge que não é imagem). [ASSUMPTION: copy] */
export const mediaKindError = (kinds: readonly string[]) =>
  `Esta mídia não serve aqui. Escolha ${kinds.map((kind) => MEDIA_KIND_NAMES[kind] ?? kind).join(' ou ')}.`;

/**
 * Os `kind` que o campo aceita (`mediaKinds`, 8.7), ou `null` sem filtro. Malformado (não lista de
 * textos, ou vazia) vale sem filtro, com um aviso no Sentry.
 */
export function mediaKindsOf(node: SchemaNode): readonly string[] | null {
  const kinds: unknown = node.annotation.mediaKinds;
  if (kinds === undefined) return null;
  if (Array.isArray(kinds) && kinds.length > 0 && kinds.every((kind) => typeof kind === 'string' && kind)) {
    return kinds as string[];
  }
  warnUnknownAnnotation('mediaKinds', JSON.stringify(kinds) ?? typeof kinds);
  return null;
}

/** O lado da miniatura das opções, em dp. */
const THUMB = 64;

/** As URLs das imagens remotas do catálogo, no formato do `media` das visões (`{mediaKey: {url}}`). */
function remoteUrls(catalog: Readonly<Record<string, MediaEntry>>): Record<string, { url: string }> {
  const urls: Record<string, { url: string }> = {};
  for (const [key, entry] of Object.entries(catalog)) {
    if (entry.source === 'remote' && entry.url) urls[key] = { url: entry.url };
  }
  return urls;
}

/** O texto vazio (ausente ou só espaços): o `alt` irmão que o envio pode preencher. */
const isBlank = (value: unknown) => value === undefined || (typeof value === 'string' && !value.trim());

/**
 * `media`: uma chave do catálogo de mídia do rascunho (`catalog`, 8.6), com a arte local das
 * `bundled` e a miniatura das `remote`, e ENVIAR IMAGEM (arquivo, texto alternativo e prefixo
 * opcional). O envio que dá certo escolhe a imagem nova e, se o `alt` ao lado está vazio, o preenche.
 * Tocar na escolhida a desfaz, menos no campo obrigatório.
 */
export function MediaField({ node, value, onChange, pointer, label, required, enclosing, setSibling }: FieldProps) {
  const env = useEditor();
  const catalog = env.mediaCatalog;
  // Com `mediaKinds` (a arte do Badge, 8.7), só as entradas desses `kind`.
  const kinds = mediaKindsOf(node);
  const keys = Object.keys(catalog)
    .filter((key) => !kinds || kinds.includes(catalog[key]!.kind))
    .sort();
  const selected = typeof value === 'string' && value ? value : undefined;
  // A chave gravada que saiu do catálogo continua à vista (e escolhida), marcada; a de outro `kind`
  // também, com o erro no campo.
  if (selected && !keys.includes(selected)) keys.push(selected);
  const wrongKind = selected && kinds && catalog[selected] && !kinds.includes(catalog[selected].kind) ? kinds : null;
  // O envio só manda imagem: sem `image` em `mediaKinds`, não há ENVIAR IMAGEM.
  const canUpload = !kinds || kinds.includes('image');
  const testID = fieldTestId(pointer);
  const [open, setOpen] = useState(false);
  const [uploaded, setUploaded] = useState<string | null>(null);
  // Só o objeto em volta que tem `alt` recebe o texto do envio.
  const owner = enclosing[enclosing.length - 1];
  const remote = useMemo(() => [remoteUrls(catalog)], [catalog]);
  const hasAlt = owner ? propertiesOf(env.files, owner.node).some((entry) => entry.name === 'alt') : false;

  const pick = (key: string) => {
    setUploaded(null);
    if (key !== selected) onChange(() => key);
    else if (!required) onChange(() => undefined);
  };

  const done = (mediaKey: string, alt: string) => {
    onChange(() => mediaKey);
    if (hasAlt && setSibling) setSibling('alt', (previous) => (isBlank(previous) ? alt : previous));
    setOpen(false);
    setUploaded(mediaKey);
  };

  return (
    <View style={fieldStyles.field}>
      <Text style={fieldStyles.label}>{label}</Text>
      {node.annotation.help ? <Text style={fieldStyles.help}>{node.annotation.help}</Text> : null}
      <RemoteMediaProvider media={remote}>
        <View
          ref={(view) => env.register(pointer, view as Focusable | null)}
          tabIndex={-1}
          nativeID={fieldId(pointer)}
          role="group"
          aria-label={label}
          style={styles.options}
          testID={testID}
        >
          {keys.length === 0 ? <Text style={fieldStyles.muted}>{MEDIA_EMPTY}</Text> : null}
          {keys.map((key) => {
            const entry = catalog[key];
            const here = key === selected;
            return (
              <Pressable
                key={key}
                {...focusRingProps()}
                accessibilityRole="button"
                accessibilityLabel={mediaOptionLabel(key, entry)}
                accessibilityState={{ selected: here }}
                onPress={() => pick(key)}
                style={[styles.option, here ? styles.optionSelected : null]}
                testID={`${testID}-${key}`}
              >
                <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
                  <MediaImage mediaKey={key} alt={key} size={THUMB} testID={`${testID}-${key}-thumb`} />
                </View>
                <Text style={[styles.optionText, here ? styles.optionTextSelected : null]} numberOfLines={2}>
                  {entry ? key : missingKeyLabel(key)}
                </Text>
                {entry ? (
                  <Text style={fieldStyles.key}>{MEDIA_SOURCE_LABELS[entry.source] ?? entry.source}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </RemoteMediaProvider>
      {wrongKind ? (
        <Text style={fieldStyles.error} accessibilityRole="alert" testID={`${testID}-error`}>
          {mediaKindError(wrongKind)}
        </Text>
      ) : null}
      {uploaded ? (
        <Text style={fieldStyles.muted} accessibilityRole="alert" testID={`${testID}-uploaded`}>
          {mediaUploaded(uploaded)}
        </Text>
      ) : null}
      {!canUpload ? null : open ? (
        <UploadForm testID={`${testID}-upload`} onDone={done} onCancel={() => setOpen(false)} />
      ) : (
        <View style={fieldStyles.actions}>
          <Button
            label={MEDIA_UPLOAD_LABEL}
            variant="ghost"
            small
            disabled={env.busy || env.locked}
            onPress={() => {
              setUploaded(null);
              setOpen(true);
            }}
            testID={`${testID}-upload-open`}
          />
        </View>
      )}
    </View>
  );
}

/**
 * O formulário do envio: arquivo, texto alternativo obrigatório e prefixo opcional. O tipo e o
 * tamanho são conferidos no navegador, sem chamar a API; as dimensões, só pela API. ENVIAR fica
 * desabilitado sem arquivo válido e sem texto alternativo.
 */
function UploadForm({
  testID,
  onDone,
  onCancel,
}: {
  testID: string;
  onDone: (mediaKey: string, alt: string) => void;
  onCancel: () => void;
}) {
  const env = useEditor();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [alt, setAlt] = useState('');
  const [prefix, setPrefix] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadFailure, setReloadFailure] = useState<string | null>(null);
  // O resultado que chega depois de o formulário sair (CANCELAR, troca de Atividade) é ignorado.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const fileProblem = file ? imageFileProblem(file) : null;
  const prefixError = imagePrefixOk(prefix) ? undefined : MEDIA_PREFIX_INVALID;
  const altError = [...alt.trim()].length > IMAGE_ALT_MAX ? MEDIA_ALT_TOO_LONG : undefined;
  const ready =
    file !== null && fileProblem === null && imageAltOk(alt) && !prefixError && !conflict && !env.busy && !env.locked;

  const send = async () => {
    if (!file || !ready || sending) return;
    setSending(true);
    setFailure(null);
    try {
      const mediaKey = await env.uploadImage(file, file.name, alt, prefix);
      if (!mounted.current) return;
      onDone(mediaKey, alt.trim());
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      if (!mounted.current) return;
      // O 401 fica com o ponto único da sessão (leva a Entrar).
      if (error instanceof ApiError && error.status === 401) return;
      const code = error instanceof ApiError ? error.code : UNKNOWN_ERROR;
      if (code === DRAFT_CONFLICT) setConflict(true);
      else setFailure(code);
    } finally {
      if (mounted.current) setSending(false);
    }
  };

  // Falhou: a faixa de conflito fica, com o erro abaixo dela.
  const reload = async () => {
    setReloading(true);
    setReloadFailure(null);
    try {
      await env.reloadDraft();
      if (!mounted.current) return;
      setConflict(false);
    } catch (error) {
      captureError(error);
      if (!mounted.current) return;
      setReloadFailure(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
    } finally {
      if (mounted.current) setReloading(false);
    }
  };

  const shown = fileProblem ?? failure;
  return (
    <View style={styles.form} role="group" aria-label={MEDIA_FORM_TITLE} testID={testID}>
      <Text style={fieldStyles.label} accessibilityRole="header">
        {MEDIA_FORM_TITLE}
      </Text>
      {conflict ? (
        <StatusBanner
          tone="notice"
          text={MEDIA_CONFLICT}
          action={{ label: MEDIA_RELOAD_LABEL, onPress: () => void reload(), busy: reloading }}
          testID={`${testID}-conflict`}
        />
      ) : null}
      {conflict && reloadFailure ? (
        <Text style={fieldStyles.error} accessibilityRole="alert" testID={`${testID}-reload-failure`}>
          {`${MEDIA_RELOAD_FAILED} ${panelErrorFor(reloadFailure)}`}
        </Text>
      ) : null}
      <FilePicker
        label={MEDIA_FILE_LABEL}
        accept={IMAGE_TYPES.join(',')}
        disabled={sending}
        onPick={(next) => {
          setFailure(null);
          setFile(next);
        }}
        testID={`${testID}-file`}
      />
      <TextField
        label={MEDIA_ALT_LABEL}
        value={alt}
        onChangeText={(text) => {
          setFailure(null);
          setAlt(text);
        }}
        hint={MEDIA_ALT_HINT}
        error={altError}
        errorRole="alert"
        autoComplete="off"
        testID={`${testID}-alt`}
      />
      <TextField
        label={MEDIA_PREFIX_LABEL}
        value={prefix}
        onChangeText={(text) => {
          setFailure(null);
          setPrefix(text);
        }}
        hint={MEDIA_PREFIX_HINT}
        error={prefixError}
        errorRole="alert"
        maxLength={IMAGE_PREFIX_MAX}
        autoCapitalize="none"
        autoComplete="off"
        testID={`${testID}-prefix`}
      />
      {shown ? (
        <Text style={fieldStyles.error} accessibilityRole="alert" testID={`${testID}-failure`}>
          {panelErrorFor(shown)}
        </Text>
      ) : null}
      <View style={fieldStyles.actions}>
        <Button
          label={MEDIA_SEND_LABEL}
          small
          busy={sending}
          disabled={!ready}
          onPress={() => void send()}
          testID={`${testID}-send`}
        />
        <Button
          label={MEDIA_CANCEL_LABEL}
          variant="ghost"
          small
          disabled={sending}
          onPress={onCancel}
          testID={`${testID}-cancel`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  option: {
    width: THUMB + spacing[4] * 2,
    alignItems: 'center',
    gap: spacing[1],
    padding: spacing[2],
    minHeight: size.touchMin,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    backgroundColor: color.surface,
  },
  optionSelected: { borderColor: color.blue, backgroundColor: color.blueLt },
  optionText: { ...typography.caption, color: color.ink, textAlign: 'center' },
  optionTextSelected: { ...typography.caption, color: color.blue },
  form: {
    gap: spacing[3],
    padding: spacing[4],
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
});
