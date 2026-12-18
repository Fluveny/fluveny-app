import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { captureError } from '../observability/sentry';
import { Button, Card, Pressable3D, StatusBanner, TextField } from '../ui';
import { color, layout, rounded, size, spacing, typography } from '../ui/tokens';
import { ROLE_LABELS } from './areas';
import { ConfirmDialog, panelFocus, type Focusable } from './ConfirmDialog';
import { panelErrorFor } from './errors';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { STAFF_QUERY_KEY } from './paths';
import { useStaff } from './staff';
import {
  canDeactivate,
  canMarkApprover,
  createTeamAccount,
  deactivateTeamAccount,
  displayName,
  reactivateTeamAccount,
  setContentApprover,
  STATUS_LABELS,
  TEAM_ACCOUNTS_QUERY_KEY,
  useTeamAccounts,
  type TeamAccount,
  type TeamRole,
} from './teamAccounts';

// Copy de Contas da equipe (4.3, UX-DR156; revisão de UX de 04/12, UX-DR159). Os erros, em `src/staff/errors.ts`.
export const CREATE_ACCOUNT_LABEL = 'CRIAR CONTA';
export const NAME_FIELD = 'Nome';
export const EMAIL_FIELD = 'E-mail';
export const ROLE_FIELD = 'Papel';
export const CREATE_LABEL = 'CRIAR';
export const CANCEL_LABEL = 'CANCELAR';
export const DEACTIVATE_LABEL = 'DESATIVAR';
export const REACTIVATE_LABEL = 'REATIVAR';
export const COLUMNS = ['Nome', 'E-mail', 'Papel', 'Status', 'Aprovador de conteúdo', 'Ações'] as const;
export const TABLE_LABEL = 'Contas da equipe';
export const inviteSent = (email: string) => `Convite enviado para ${email}.`;
export const deactivateTitle = (name: string) => `Desativar a conta de ${name}?`;
export const deactivateBody = (name: string, email: string) => `${name} (${email}) perde o acesso ao Painel na hora.`;
// [ASSUMPTION: copy] A validação local do formulário e o aviso da reativação.
export const NAME_EMPTY = 'Digite o nome.';
export const EMAIL_EMPTY = 'Digite o e-mail.';
export const EMAIL_INVALID = 'Digite um e-mail válido.';
export const reactivated = (name: string) => `A conta de ${name} foi reativada.`;
export const deactivated = (name: string) => `A conta de ${name} foi desativada.`;
// Aprovador de conteúdo (8.9, AD-12). [ASSUMPTION: copy]
export const APPROVER_LABEL = 'Aprovador de conteúdo';
export const APPROVER_YES = 'Sim';
export const APPROVER_NO = 'Não';
/** O rótulo do switch no leitor de tela: a marca e a conta. */
export const approverSwitchLabel = (name: string) => `${APPROVER_LABEL}: ${name}`;
export const approverOn = (name: string) => `${name} agora é Aprovador de conteúdo.`;
export const approverOff = (name: string) => `${name} não é mais Aprovador de conteúdo.`;

/** Os limites do contrato (`CreateTeamAccountRequest`). */
const NAME_MAX = 60;
const EMAIL_MAX = 254;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** As opções de Papel, na ordem do formulário; o padrão é Criador de Conteúdo. */
const ROLE_OPTIONS: readonly TeamRole[] = ['CONTENT_CREATOR', 'ADMIN'];

/**
 * Contas da equipe (4.3, FR-32, UX-DR156), só do Administrador: a tabela com
 * nome, e-mail, papel, status e ações, a criação por convite num formulário
 * na página, a desativação com confirmação e a reativação. DESATIVAR some na
 * própria conta e no último Administrador ativo. A regra de verdade é da API.
 */
export function TeamAccounts() {
  const client = useQueryClient();
  const staff = useStaff();
  const accounts = useTeamAccounts();
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [target, setTarget] = useState<TeamAccount | null>(null);
  const [origin, setOrigin] = useState<Focusable | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [reactivating, setReactivating] = useState<string | null>(null);
  // A marca de Aprovador sendo gravada, por conta: o switch mostra o valor novo até a resposta.
  const [marking, setMarking] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const inFlight = useRef(false);
  // Trava do toque duplo por conta (o estado `marking` só chega no próximo render) e as contas
  // desativadas nesta tela, que não ganham a marca de volta no cache por uma resposta atrasada.
  const markingIds = useRef(new Set<string>());
  const deactivatedIds = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = () => client.invalidateQueries({ queryKey: TEAM_ACCOUNTS_QUERY_KEY });

  /** O erro da ação: o 401 já leva a Entrar (`useStaffSessionExpiry`); o resto vira texto. */
  const fail = (error: unknown) => {
    if (!(error instanceof ApiError)) captureError(error);
    if (error instanceof ApiError && error.status === 401) return;
    if (!mounted.current) return;
    const code = error instanceof ApiError ? error.code : UNKNOWN_ERROR;
    setFailure(code);
    // A conta mudou por fora (404) ou a regra barrou (409): a lista relida mostra o estado de agora.
    if (error instanceof ApiError && (error.status === 404 || error.status === 409)) void refresh();
  };

  const askDeactivation = (account: TeamAccount) => {
    setOrigin(panelFocus.current());
    setNotice(null);
    setFailure(null);
    setTarget(account);
  };

  const deactivate = async () => {
    if (!target || inFlight.current) return;
    inFlight.current = true;
    setDeactivating(true);
    try {
      await deactivateTeamAccount(target.id);
      deactivatedIds.current.add(target.id);
      await refresh();
      if (mounted.current) setNotice(deactivated(displayName(target)));
    } catch (error) {
      fail(error);
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setDeactivating(false);
        setTarget(null);
      }
    }
  };

  const reactivate = async (account: TeamAccount) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setReactivating(account.id);
    setNotice(null);
    setFailure(null);
    try {
      await reactivateTeamAccount(account.id);
      deactivatedIds.current.delete(account.id);
      await refresh();
      if (mounted.current) setNotice(reactivated(displayName(account)));
    } catch (error) {
      fail(error);
    } finally {
      inFlight.current = false;
      if (mounted.current) setReactivating(null);
    }
  };

  /**
   * Liga ou desliga a marca de Aprovador de conteúdo (8.9): o switch muda na hora; com erro, volta ao
   * valor anterior e mostra a mensagem. A própria conta relê `staff/me` (APROVAR e PUBLICAR seguem a marca).
   */
  const toggleApprover = async (account: TeamAccount) => {
    if (markingIds.current.has(account.id)) return;
    markingIds.current.add(account.id);
    const next = !account.contentApprover;
    setMarking((current) => new Map(current).set(account.id, next));
    setNotice(null);
    setFailure(null);
    try {
      await setContentApprover(account.id, next);
      // Desativada no meio do caminho, a conta perdeu a marca no servidor: o cache não a liga de novo.
      const dropped = next && deactivatedIds.current.has(account.id);
      client.setQueryData<TeamAccount[]>(TEAM_ACCOUNTS_QUERY_KEY, (current) =>
        current?.map((other) =>
          other.id === account.id && !dropped && other.status !== 'DEACTIVATED'
            ? { ...other, contentApprover: next }
            : other,
        ),
      );
      void refresh();
      if (staff.data && account.email.toLowerCase() === staff.data.email.toLowerCase()) {
        void client.invalidateQueries({ queryKey: STAFF_QUERY_KEY });
      }
      if (mounted.current) setNotice(next ? approverOn(displayName(account)) : approverOff(displayName(account)));
    } catch (error) {
      fail(error);
    } finally {
      markingIds.current.delete(account.id);
      if (mounted.current) {
        setMarking((current) => {
          const without = new Map(current);
          without.delete(account.id);
          return without;
        });
      }
    }
  };

  if (accounts.data === undefined) {
    if (accounts.isError) {
      const code = accounts.error instanceof ApiError ? accounts.error.code : UNKNOWN_ERROR;
      return (
        <View style={styles.status} testID="team-accounts-error">
          <Text style={styles.failure} accessibilityRole="alert">
            {panelErrorFor(code)}
          </Text>
          <Button label={RETRY_LABEL} small onPress={() => void accounts.refetch()} testID="team-accounts-retry" />
        </View>
      );
    }
    return (
      <View style={styles.status} testID="team-accounts-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }

  // Sem a sessão lida, não se sabe qual é a própria linha: nenhuma ação até ela chegar.
  const ownEmail = staff.data?.email;
  const list = accounts.data;
  const targetName = target ? displayName(target) : '';

  return (
    <View style={styles.page} testID="team-accounts">
      {creating ? (
        <CreateForm
          onCancel={() => setCreating(false)}
          onCreated={(account) => {
            setCreating(false);
            setFailure(null);
            setNotice(inviteSent(account.email));
            client.setQueryData<TeamAccount[]>(TEAM_ACCOUNTS_QUERY_KEY, (current) =>
              current ? [...current.filter((other) => other.id !== account.id), account] : current,
            );
            void refresh();
          }}
        />
      ) : (
        <View style={styles.toolbar}>
          <Button
            label={CREATE_ACCOUNT_LABEL}
            small
            onPress={() => {
              setNotice(null);
              setFailure(null);
              setCreating(true);
            }}
            testID="team-accounts-create"
          />
        </View>
      )}
      {notice ? <StatusBanner tone="notice" text={notice} testID="team-accounts-notice" /> : null}
      {failure ? (
        <Text style={styles.failure} accessibilityRole="alert" testID="team-accounts-failure">
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <View role="table" aria-label={TABLE_LABEL} style={styles.table} testID="team-accounts-table">
        <View role="row" style={[styles.row, styles.head]}>
          {COLUMNS.map((column, index) => (
            <View key={column} role="columnheader" style={[styles.cell, CELL_WIDTHS[index]]}>
              <Text style={styles.headText}>{column}</Text>
            </View>
          ))}
        </View>
        {list.map((account) => (
          <View key={account.id} role="row" style={styles.row} testID={`team-account-${account.id}`}>
            <View role="cell" style={[styles.cell, CELL_WIDTHS[0]]}>
              <Text style={styles.name}>{account.name?.trim() || '—'}</Text>
            </View>
            <View role="cell" style={[styles.cell, CELL_WIDTHS[1]]}>
              <Text style={styles.text}>{account.email}</Text>
            </View>
            <View role="cell" style={[styles.cell, CELL_WIDTHS[2]]}>
              <Text style={styles.text}>{ROLE_LABELS[account.role]}</Text>
            </View>
            <View role="cell" style={[styles.cell, CELL_WIDTHS[3]]}>
              <Text style={account.status === 'DEACTIVATED' ? styles.muted : styles.text}>
                {STATUS_LABELS[account.status]}
              </Text>
            </View>
            <View role="cell" style={[styles.cell, CELL_WIDTHS[4]]}>
              {canMarkApprover(account) ? (
                <ApproverSwitch
                  value={marking.get(account.id) ?? account.contentApprover}
                  busy={marking.has(account.id)}
                  disabled={(deactivating && target?.id === account.id) || reactivating === account.id}
                  label={approverSwitchLabel(displayName(account))}
                  onToggle={() => void toggleApprover(account)}
                  testID={`team-account-approver-${account.id}`}
                />
              ) : (
                <Text style={styles.muted} testID={`team-account-approver-${account.id}`}>
                  {account.contentApprover ? APPROVER_YES : APPROVER_NO}
                </Text>
              )}
            </View>
            <View role="cell" style={[styles.cell, CELL_WIDTHS[5]]}>
              {ownEmail === undefined ? null : account.status === 'DEACTIVATED' ? (
                <Button
                  label={REACTIVATE_LABEL}
                  variant="ghost"
                  small
                  busy={reactivating === account.id}
                  accessibilityLabel={`${REACTIVATE_LABEL} ${displayName(account)}`}
                  onPress={() => void reactivate(account)}
                  testID={`team-account-reactivate-${account.id}`}
                />
              ) : canDeactivate(account, list, ownEmail) ? (
                <Button
                  label={DEACTIVATE_LABEL}
                  variant="ghost"
                  small
                  accessibilityLabel={`${DEACTIVATE_LABEL} ${displayName(account)}`}
                  onPress={() => askDeactivation(account)}
                  testID={`team-account-deactivate-${account.id}`}
                />
              ) : null}
            </View>
          </View>
        ))}
      </View>
      <ConfirmDialog
        open={target !== null}
        title={deactivateTitle(targetName)}
        body={target ? deactivateBody(targetName, target.email) : ''}
        confirmLabel={DEACTIVATE_LABEL}
        cancelLabel={CANCEL_LABEL}
        busy={deactivating}
        onConfirm={() => void deactivate()}
        onCancel={() => setTarget(null)}
        returnFocus={origin}
        testID="team-deactivate-dialog"
      />
    </View>
  );
}

/** A página `/painel/contas`: o layout do Painel com as Contas da equipe. */
export function PanelTeamAccounts() {
  return (
    <PanelShell area="contas">
      <TeamAccounts />
    </PanelShell>
  );
}

/**
 * O formulário de criação, na página: Nome, E-mail e Papel (padrão Criador de
 * Conteúdo), CRIAR e CANCELAR. A validação local é de preenchimento e formato;
 * o e-mail ocupado (409 `EMAIL_TAKEN`) aparece no campo de e-mail.
 */
function CreateForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (account: TeamAccount) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('CONTENT_CREATOR');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const nameError = tried && !name.trim() ? NAME_EMPTY : undefined;
  const emailError = !tried
    ? undefined
    : !email.trim()
      ? EMAIL_EMPTY
      : !EMAIL_FORMAT.test(email.trim())
        ? EMAIL_INVALID
        : failure === 'EMAIL_TAKEN'
          ? panelErrorFor(failure)
          : undefined;

  const submit = async () => {
    if (inFlight.current) return;
    setTried(true);
    setFailure(null);
    if (!name.trim() || !email.trim() || !EMAIL_FORMAT.test(email.trim())) return;
    inFlight.current = true;
    setSending(true);
    try {
      const account = await createTeamAccount({ name: name.trim(), email: email.trim(), role });
      if (mounted.current) onCreated(account);
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      if (error instanceof ApiError && error.status === 401) return;
      if (mounted.current) setFailure(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  return (
    <View style={styles.form} testID="team-create-form">
      <TextField
        label={NAME_FIELD}
        value={name}
        onChangeText={(text) => {
          setFailure(null);
          setName(text);
        }}
        autoComplete="off"
        maxLength={NAME_MAX}
        error={nameError}
        errorRole="alert"
        testID="team-create-name"
      />
      <TextField
        label={EMAIL_FIELD}
        value={email}
        onChangeText={(text) => {
          setFailure(null);
          setEmail(text);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        maxLength={EMAIL_MAX}
        error={emailError}
        errorRole="alert"
        testID="team-create-email"
      />
      <View role="radiogroup" aria-label={ROLE_FIELD} style={styles.roles}>
        <Text style={styles.label} importantForAccessibility="no" aria-hidden>
          {ROLE_FIELD}
        </Text>
        <View style={styles.roleOptions}>
          {ROLE_OPTIONS.map((option) => (
            <View key={option} style={styles.roleOption}>
              <Card
                tone={role === option ? 'selected' : 'neutral'}
                onPress={() => setRole(option)}
                disabled={sending}
                accessibilityLabel={ROLE_LABELS[option]}
                accessibilityRole="radio"
                testID={`team-create-role-${option}`}
              >
                <Text style={styles.name}>{ROLE_LABELS[option]}</Text>
              </Card>
            </View>
          ))}
        </View>
      </View>
      {failure && failure !== 'EMAIL_TAKEN' ? (
        <Text style={styles.failure} accessibilityRole="alert" testID="team-create-failure">
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label={CREATE_LABEL} small busy={sending} onPress={() => void submit()} testID="team-create-submit" />
        <Button
          label={CANCEL_LABEL}
          variant="ghost"
          small
          disabled={sending}
          onPress={onCancel}
          testID="team-create-cancel"
        />
      </View>
    </View>
  );
}

/**
 * O switch "Aprovador de conteúdo" de uma conta (8.9): papel `switch` com o rótulo da marca e da conta,
 * o estado `checked` e o texto Sim/Não ao lado do trilho. Enquanto grava, fica ocupado.
 */
function ApproverSwitch({
  value,
  busy,
  disabled,
  label,
  onToggle,
  testID,
}: {
  value: boolean;
  busy: boolean;
  disabled: boolean;
  label: string;
  onToggle: () => void;
  testID: string;
}) {
  return (
    <Pressable3D
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onToggle}
      edge={{ color: color.surface, height: 0 }}
      minHeight={size.touchMin}
      style={styles.switchRow}
      testID={testID}
    >
      <View style={[styles.track, value ? styles.trackOn : null]}>
        <View style={[styles.thumb, value ? styles.thumbOn : null]} />
      </View>
      <Text style={styles.text} importantForAccessibility="no" aria-hidden>
        {value ? APPROVER_YES : APPROVER_NO}
      </Text>
    </Pressable3D>
  );
}

/** A largura relativa de cada coluna: Nome, E-mail, Papel, Status, Aprovador de conteúdo, Ações. */
const CELL_WIDTHS = [{ flex: 3 }, { flex: 4 }, { flex: 3 }, { flex: 3 }, { flex: 3 }, { flex: 3 }] as const;

const styles = StyleSheet.create({
  page: { gap: spacing[4] },
  toolbar: { flexDirection: 'row' },
  status: { alignItems: 'flex-start', gap: spacing[4], paddingVertical: spacing[4] },
  failure: { ...typography.bodyStrong, color: color.redDk },
  table: {
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.touchMin + spacing[3],
    borderTopWidth: size.border,
    borderTopColor: color.line,
  },
  head: { borderTopWidth: 0, backgroundColor: color.canvas, minHeight: size.touchMin },
  cell: { paddingHorizontal: spacing[3], paddingVertical: spacing[2], justifyContent: 'center' },
  headText: { ...typography.meta, color: color.mutedStrong },
  name: { ...typography.item, color: color.ink },
  text: { ...typography.body, color: color.ink },
  muted: { ...typography.body, color: color.mutedStrong },
  form: {
    gap: spacing[4],
    padding: spacing[6],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    maxWidth: layout.columnMax,
  },
  roles: { gap: spacing[2] },
  label: { ...typography.meta, color: color.ink },
  roleOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  roleOption: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], alignSelf: 'flex-start' },
  track: {
    width: size.checkbox * 2,
    height: size.checkbox,
    borderRadius: rounded.full,
    borderWidth: size.border,
    borderColor: color.lineDk,
    backgroundColor: color.canvas,
    padding: spacing[1] / 2,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: color.blue, borderColor: color.blue },
  thumb: {
    width: size.checkbox - size.border * 2 - spacing[1],
    height: size.checkbox - size.border * 2 - spacing[1],
    borderRadius: rounded.full,
    backgroundColor: color.lineDk,
  },
  thumbOn: { alignSelf: 'flex-end', backgroundColor: color.surface },
});
