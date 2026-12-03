import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { QueryClientContext } from '@tanstack/react-query';

import { ApiError, putNoContent } from '../../api/client';
import { messageFor, UNKNOWN_ERROR } from '../../api/errors';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import { captureError } from '../../observability/sentry';
import { RenderedText, renderLabel, useRenderVars, type ContentText, type RenderContext } from '../../renderer';
import { Button, Card, ModeTag } from '../../ui';
import { color, spacing, typography } from '../../ui/tokens';
import { useVisitor } from '../../visitor/useVisitor';
import { usePlayerSession } from '../playerSession';
import type { ActivityProps, ActivityView } from '../registry';

type SwipeView = Extract<ActivityView, { type: 'swipe' }>;
type SwipeItem = SwipeView['items'][number];
/** A escolha de um cartão, no formato do contrato (`likes`, 3.4). */
export type Preference = 'like' | 'dislike';

export const LIKE_LABEL = 'I LIKE';
export const DISLIKE_LABEL = "I DON'T LIKE";
export const CONTINUE_LABEL = 'CONTINUE';
export const TRY_AGAIN_LABEL = 'TRY AGAIN';
/** A origem do menu (UX-DR125). */
export const CHOICES_ORIGIN = "We'll use your choices in the next activities.";

/** O contador do cartão ("1 of 5"). */
export const counterText = (position: number, total: number) => `${position} of ${total}`;

/** A Variável do Aluno de um item do Swipe (`{likes.<itemKey>}`, AD-8). */
export const likesVariable = (itemKey: string) => `likes.${itemKey}` as const;

/** A frase do conteúdo como rótulo de botão: sem o ponto final ("I like coffee"). */
const asButtonLabel = (sentence: string) => sentence.trim().replace(/[.!]+$/, '');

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

type Phase = 'cards' | 'saving' | 'failed' | 'menu';

/**
 * Swipe de preferências (FR-21, UX-DR56, UX-DR86, 3.4): tag GAME TIME, título,
 * `instruction`, o contador "n of m" e um cartão por vez com o `label` (cantos
 * `sheet`), com I DON'T LIKE (`danger`) e I LIKE (`success`) lado a lado; tocar
 * marca e passa ao próximo. Depois do último, grava as escolhas (o Aluno no
 * perfil, `PUT /students/me/swipe-choices`, e no 204 atualiza o perfil em
 * cache; o Visitante só no aparelho, `likes.<itemKey>`, sem rede) e mostra o
 * cartão com o `menuTitle`, as frases na ordem dos cartões e a origem
 * (UX-DR125); CONTINUE conclui com `viewed`. Falha: `messageFor(code)` no
 * rodapé, TRY AGAIN, e a tela fica. Só toque (UX-DR128): sem deslizar, sem
 * voltar cartão e sem pré-seleção (sempre começa do primeiro).
 */
export function SwipeActivity({ activity, versionId, setFooter, advance }: ActivityProps) {
  const context = useRenderVars();
  const { store } = useVisitor();
  const { mode } = usePlayerSession();
  // Fora de um `QueryClientProvider` (testes de uma Atividade solta), sem cliente: só o Visitante.
  const client = useContext(QueryClientContext);
  const view = activity as SwipeView;
  const items = useMemo(() => list(view.items), [view.items]);
  const total = items.length;
  const asStudent = mode === 'student' && client !== undefined;

  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<Record<string, Preference>>({});
  const [phase, setPhase] = useState<Phase>(total === 0 ? 'menu' : 'cards');
  /** A gravação falhou: a tela fica, com `messageFor(code)` no rodapé. */
  const [failed, setFailed] = useState<string | null>(null);

  /** Trava síncrona: um toque duplo no último cartão ou no TRY AGAIN grava uma vez só. */
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const save = useCallback(
    async (all: Record<string, Preference>) => {
      if (busy.current) return;
      busy.current = true;
      setPhase('saving');
      setFailed(null);
      try {
        if (asStudent) {
          // O Aluno grava no perfil (3.4); o Visitante, só no aparelho (nunca vai para a API).
          await putNoContent('/api/v1/students/me/swipe-choices', {
            versionId,
            activityKey: view.activityKey,
            choices: all,
          });
          client?.setQueryData<StudentProfile | null>(STUDENT_QUERY_KEY, (profile) =>
            profile ? { ...profile, likes: { ...profile.likes, ...all } } : profile,
          );
        } else {
          for (const [itemKey, preference] of Object.entries(all)) {
            await store.setVariable(likesVariable(itemKey), preference);
          }
        }
      } catch (error) {
        busy.current = false;
        if (!(error instanceof ApiError)) captureError(error);
        if (mounted.current) {
          setFailed(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
          setPhase('failed');
        }
        return;
      }
      busy.current = false;
      if (!mounted.current) return;
      setPhase('menu');
    },
    [asStudent, versionId, view.activityKey, client, store],
  );

  const mark = (item: SwipeItem, preference: Preference) => {
    if (phase !== 'cards' || busy.current) return;
    const next = { ...choices, [item.itemKey]: preference };
    setChoices(next);
    if (index + 1 < total) {
      setIndex(index + 1);
      AccessibilityInfo.announceForAccessibility(counterText(index + 2, total));
      return;
    }
    void save(next);
  };

  // O menu é anunciado quando aparece.
  const menuTitle = plain(view.menuTitle, context);
  useEffect(() => {
    if (phase === 'menu' && total > 0) {
      AccessibilityInfo.announceForAccessibility(menuTitle ? `${menuTitle}. ${CHOICES_ORIGIN}` : CHOICES_ORIGIN);
    }
  }, [phase, menuTitle, total]);

  useEffect(() => {
    if (phase === 'menu') {
      setFooter({ label: CONTINUE_LABEL, onPress: () => void advance({ outcome: 'viewed', xp: 0 }) });
    } else if (phase === 'saving') {
      setFooter({ label: CONTINUE_LABEL, busy: true, onPress: () => {} });
    } else if (phase === 'failed') {
      setFooter({
        label: TRY_AGAIN_LABEL,
        onPress: () => void save(choices),
        message: messageFor(failed ?? UNKNOWN_ERROR),
      });
    } else {
      // Os dois botões do cartão são a ação; o rodapé fica vazio.
      setFooter(null);
    }
  }, [setFooter, phase, failed, choices, save, advance]);

  const item = items[Math.min(index, total - 1)];
  const label = item ? plain(item.label, context) : '';
  // O leitor de tela ouve a frase do próprio conteúdo ("I like coffee"), nunca uma montada no código.
  const likeLabel = item ? asButtonLabel(plain(item.likeSentence, context)) || LIKE_LABEL : LIKE_LABEL;
  const dislikeLabel = item ? asButtonLabel(plain(item.dislikeSentence, context)) || DISLIKE_LABEL : DISLIKE_LABEL;

  return (
    <View style={styles.body} testID="swipe-activity">
      <ModeTag label="GAME TIME" />
      <RenderedText
        style={styles.title}
        accessibilityRole="header"
        text={view.title}
        vars={context.vars}
        pronoun={context.pronoun}
      />
      {phase === 'menu' ? (
        total > 0 ? (
          <Card tone="reward" testID="swipe-menu">
            <View style={styles.menu}>
              <RenderedText
                style={styles.menuTitle}
                accessibilityRole="header"
                text={view.menuTitle}
                vars={context.vars}
                pronoun={context.pronoun}
              />
              {items.map((entry) => {
                const sentence = choices[entry.itemKey] === 'like' ? entry.likeSentence : entry.dislikeSentence;
                return (
                  <RenderedText
                    key={entry.itemKey}
                    style={styles.sentence}
                    text={sentence}
                    vars={context.vars}
                    pronoun={context.pronoun}
                    accessible
                    accessibilityLabel={plain(sentence, context)}
                    testID={`swipe-sentence-${entry.itemKey}`}
                  />
                );
              })}
              <Text style={styles.origin} testID="swipe-origin">
                {CHOICES_ORIGIN}
              </Text>
            </View>
          </Card>
        ) : null
      ) : (
        <>
          <RenderedText
            style={styles.instruction}
            text={view.instruction}
            vars={context.vars}
            pronoun={context.pronoun}
          />
          <Text style={styles.counter} testID="swipe-counter">
            {counterText(Math.min(index, total - 1) + 1, total)}
          </Text>
          {item ? (
            <Card shape="sheet" testID="swipe-card">
              <View style={styles.cardBody}>
                <RenderedText
                  style={styles.item}
                  text={item.label}
                  vars={context.vars}
                  pronoun={context.pronoun}
                  accessible
                  accessibilityLabel={label}
                  testID="swipe-item"
                />
              </View>
            </Card>
          ) : null}
          {item ? (
            <View style={styles.buttons}>
              <View style={styles.half}>
                <Button
                  label={DISLIKE_LABEL}
                  variant="danger"
                  fullWidth
                  disabled={phase !== 'cards'}
                  accessibilityLabel={dislikeLabel}
                  onPress={() => mark(item, 'dislike')}
                  testID="swipe-dislike"
                />
              </View>
              <View style={styles.half}>
                <Button
                  label={LIKE_LABEL}
                  variant="success"
                  fullWidth
                  disabled={phase !== 'cards'}
                  accessibilityLabel={likeLabel}
                  onPress={() => mark(item, 'like')}
                  testID="swipe-like"
                />
              </View>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  instruction: { ...typography.body, color: color.ink },
  counter: { ...typography.caption, color: color.muted, textAlign: 'center' },
  cardBody: { minHeight: 160, alignItems: 'center', justifyContent: 'center' },
  item: { ...typography.title, color: color.ink, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: spacing[3] },
  half: { flex: 1 },
  menu: { gap: spacing[2] },
  menuTitle: { ...typography.item, color: color.ink },
  sentence: { ...typography.body, fontSize: typography.item.fontSize, color: color.ink },
  origin: { ...typography.caption, color: color.goldText },
});
