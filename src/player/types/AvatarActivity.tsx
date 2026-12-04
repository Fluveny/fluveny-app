import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { QueryClientContext } from '@tanstack/react-query';

import { ApiError, putNoContent } from '../../api/client';
import { messageFor, UNKNOWN_ERROR } from '../../api/errors';
import { STUDENT_QUERY_KEY, useCachedStudent, type StudentProfile } from '../../auth/student';
import { captureError } from '../../observability/sentry';
import { RenderedText, renderLabel, useRenderVars, type ContentText, type RenderContext } from '../../renderer';
import { AvatarPortrait, Card, ModeTag, WordChip } from '../../ui';
import { color, spacing, typography } from '../../ui/tokens';
import { useVisitor } from '../../visitor/useVisitor';
import { usePlayerSession } from '../playerSession';
import type { ActivityProps, ActivityView } from '../registry';

type AvatarView = Extract<ActivityView, { type: 'avatar' }>;
type AvatarFeature = AvatarView['features'][number];
type AvatarField = AvatarFeature['field'];
type Choices = Partial<Record<AvatarField, string>>;

export const DONE_LABEL = 'DONE';
export const CONTINUE_LABEL = 'CONTINUE';
/** A origem do parágrafo (UX-DR125). */
export const BUILT_FROM_CHOICES = 'Built from your choices.';
/** O lado da prévia do avatar, em dp (3.12). */
export const AVATAR_PREVIEW_SIZE = 120;

/** A Variável do Aluno de um campo do avatar (`{avatar.<campo>}`, AD-8). */
export const avatarVariable = (field: AvatarField) => `avatar.${field}` as const;

const list = <T,>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/** Texto puro, para o leitor de tela; conteúdo malformado vai ao Sentry. */
function plain(text: ContentText | undefined, { vars, pronoun }: RenderContext): string {
  if (text === undefined || text === null) return '';
  try {
    return renderLabel(text, vars, pronoun);
  } catch (error) {
    captureError(error);
    return '';
  }
}

/** O valor salvo, só quando ele ainda é uma opção da feature. */
function offered(feature: AvatarFeature, value: string | null | undefined): string | undefined {
  return value && list(feature.options).some((option) => option.value === value) ? value : undefined;
}

/**
 * Avatar por listas de vocabulário (FR-21, UX-DR87, 3.2): tag GAME TIME, o
 * título, e uma linha de `WordChip` por feature (tom de pele, altura, cabelo,
 * olhos) com o rótulo; com a escolha, a frase da feature logo abaixo, com a
 * Variável em ouro. DONE, liberado com todas as escolhas, grava as Variáveis
 * `avatar.<campo>` e mostra o cartão ouro "Describe yourself" com "Built from
 * your choices."; CONTINUE conclui com `viewed`. Só toque (UX-DR128). O
 * Visitante grava só no aparelho, sem rede; o Aluno grava no perfil (`PUT
 * /students/me/avatar-choices`) e, no 204, atualiza o perfil em cache. A
 * pré-seleção vem da conta (Aluno) ou do aparelho (Visitante), só quando o
 * valor é uma opção da feature. Desde a 3.12, a prévia do avatar fica logo
 * abaixo do título e se redesenha a cada escolha da tela, com o rótulo dela.
 */
export function AvatarActivity({ activity, versionId, setFooter, advance }: ActivityProps) {
  const context = useRenderVars();
  const { variables, store } = useVisitor();
  const { mode } = usePlayerSession();
  const student = useCachedStudent();
  // Fora de um `QueryClientProvider` (testes de uma Atividade solta), sem cliente: só o Visitante.
  const client = useContext(QueryClientContext);
  const view = activity as AvatarView;
  const features = useMemo(() => list(view.features), [view.features]);
  const asStudent = mode === 'student' && client !== undefined;

  /** O que o aluno tocou nesta Atividade; o campo sem toque mostra a escolha salva. */
  const [drafts, setDrafts] = useState<Choices>({});
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  /** A gravação falhou: a tela fica, com `messageFor(code)` no rodapé. */
  const [failed, setFailed] = useState<string | null>(null);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // O Aluno pré-seleciona só da conta: as Variáveis do aparelho podem ser de outro Visitante.
  const choices = useMemo<Choices>(() => {
    const result: Choices = {};
    for (const feature of features) {
      const saved = asStudent ? student?.avatar?.[feature.field] : variables[avatarVariable(feature.field)];
      const value = offered(feature, drafts[feature.field]) ?? offered(feature, saved);
      if (value) result[feature.field] = value;
    }
    return result;
  }, [features, asStudent, student, variables, drafts]);
  const complete = features.length > 0 && features.every((feature) => choices[feature.field] !== undefined);

  // As frases e o parágrafo mostram as escolhas da tela, em ouro.
  const shown = useMemo<RenderContext>(() => {
    const vars: Record<string, string> = { ...context.vars };
    for (const [field, value] of Object.entries(choices)) vars[avatarVariable(field as AvatarField)] = value;
    return { vars, pronoun: context.pronoun };
  }, [context, choices]);

  const onDone = useCallback(async () => {
    if (!complete) return;
    setSaving(true);
    setFailed(null);
    try {
      if (asStudent) {
        // O Aluno grava no perfil (3.2); o Visitante, só no aparelho (nunca vai para a API).
        await putNoContent('/api/v1/students/me/avatar-choices', {
          versionId,
          activityKey: view.activityKey,
          ...choices,
        });
        client?.setQueryData<StudentProfile | null>(STUDENT_QUERY_KEY, (profile) =>
          profile ? { ...profile, avatar: { ...profile.avatar, ...choices } } : profile,
        );
      } else {
        for (const [field, value] of Object.entries(choices)) {
          await store.setVariable(avatarVariable(field as AvatarField), value);
        }
      }
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      if (mounted.current) {
        setFailed(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
        setSaving(false);
      }
      return;
    }
    if (!mounted.current) return;
    setSaving(false);
    setDone(true);
    // O cartão ouro é anunciado quando aparece.
    const title = plain(view.paragraph?.title, shown);
    AccessibilityInfo.announceForAccessibility(title ? `${title}. ${BUILT_FROM_CHOICES}` : BUILT_FROM_CHOICES);
  }, [complete, asStudent, versionId, view.activityKey, view.paragraph, choices, shown, client, store]);

  useEffect(() => {
    if (done) {
      setFooter({ label: CONTINUE_LABEL, onPress: () => void advance({ outcome: 'viewed', xp: 0 }) });
      return;
    }
    setFooter({
      label: DONE_LABEL,
      disabled: !complete,
      busy: saving,
      onPress: () => void onDone(),
      ...(failed ? { message: messageFor(failed) } : {}),
    });
  }, [setFooter, done, complete, saving, failed, onDone, advance]);

  const choose = (field: AvatarField, value: string) => {
    setFailed(null);
    setDrafts((previous) => ({ ...previous, [field]: value }));
  };

  return (
    <View style={styles.body} testID="avatar-activity">
      <ModeTag label="GAME TIME" />
      <RenderedText
        style={styles.title}
        accessibilityRole="header"
        text={view.title}
        vars={shown.vars}
        pronoun={shown.pronoun}
      />
      <View style={styles.preview}>
        <AvatarPortrait look={choices} size={AVATAR_PREVIEW_SIZE} testID="avatar-preview" />
      </View>
      {features.map((feature) => {
        const label = plain(feature.label, shown);
        const chosen = choices[feature.field];
        return (
          <View key={feature.field} style={styles.feature} testID={`avatar-feature-${feature.field}`}>
            <Text style={styles.label} accessibilityRole="header">
              {label}
            </Text>
            <View style={styles.chips} accessibilityLabel={label}>
              {list(feature.options).map((option) => (
                <WordChip
                  key={option.value}
                  label={option.value}
                  state={option.value === chosen ? 'placed' : 'idle'}
                  disabled={done || saving}
                  onPress={() => choose(feature.field, option.value)}
                  testID={`avatar-${feature.field}-${option.value.replace(/ /g, '-')}`}
                />
              ))}
            </View>
            {chosen ? (
              <RenderedText
                style={styles.sentence}
                text={feature.sentence}
                vars={shown.vars}
                pronoun={shown.pronoun}
                accessible
                accessibilityLabel={plain(feature.sentence, shown)}
                testID={`avatar-sentence-${feature.field}`}
              />
            ) : null}
          </View>
        );
      })}
      {done && view.paragraph ? (
        <Card tone="reward" testID="avatar-paragraph">
          <View style={styles.paragraph}>
            <RenderedText
              style={styles.paragraphTitle}
              accessibilityRole="header"
              text={view.paragraph.title}
              vars={shown.vars}
              pronoun={shown.pronoun}
            />
            <RenderedText
              style={styles.paragraphText}
              text={view.paragraph.text}
              vars={shown.vars}
              pronoun={shown.pronoun}
              accessible
              accessibilityLabel={plain(view.paragraph.text, shown)}
            />
            <Text style={styles.origin} testID="avatar-origin">
              {BUILT_FROM_CHOICES}
            </Text>
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  preview: { alignItems: 'center' },
  feature: { gap: spacing[2] },
  label: { ...typography.bodyStrong, color: color.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  sentence: { ...typography.body, fontSize: typography.item.fontSize, color: color.ink },
  paragraph: { gap: spacing[2] },
  paragraphTitle: { ...typography.item, color: color.ink },
  paragraphText: { ...typography.body, color: color.ink },
  origin: { ...typography.caption, color: color.goldText },
});
