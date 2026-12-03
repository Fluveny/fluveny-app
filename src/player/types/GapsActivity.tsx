import { StyleSheet, Text, View } from 'react-native';

import { RenderedText, useRenderVars } from '../../renderer';
import { Card, ModeTag } from '../../ui';
import { color, spacing, typography } from '../../ui/tokens';
import { GapFill } from '../GapFill';
import type { ActivityProps, ActivityView } from '../registry';
import { useGapAttempt } from '../useGapAttempt';

type GapsView = Extract<ActivityView, { type: 'gaps' }>;

/** O botão da ficha do perfil (UX-DR91): a mesma ação do CHECK. */
export const SAVE_PROFILE_LABEL = 'SAVE PROFILE';
/** O título do Acerto da ficha, com todos os Itens certos (UX-DR91). */
export const PROFILE_CREATED_TITLE = 'Profile created!';
/** A origem da ficha (UX-DR125): as respostas certas vêm das escolhas do Aluno. */
export const PROFILE_ORIGIN = 'Built from your choices.';

/**
 * Completar lacunas (Fill in the Gaps, FR-19, UX-DR83, UX-DR84): as linhas com
 * as lacunas, e o banco de palavras (`bank`) ou um campo por lacuna (`typed`).
 * A mecânica é o `GapFill`; a resposta e a avaliação, o `useGapAttempt`.
 * VERIFICAR fica liberado sem lacuna vazia.
 *
 * Com `profile` (a ficha do perfil acadêmico final, 3.7, UX-DR91): tag FINAL
 * CHALLENGE, o título, o enunciado, as linhas e o banco num cartão, a linha "Built from
 * your choices." (UX-DR125) sob ele, SAVE PROFILE no lugar de CHECK e
 * "Profile created!" no Acerto. O resto segue a 1.17.
 */
export function GapsActivity({ activity, versionId, setFooter, setSheet, advance }: ActivityProps) {
  const context = useRenderVars();
  const view = activity as GapsView;
  const mode = view.mode === 'typed' ? 'typed' : 'bank';
  const profile = view.profile === true;
  const { lines, bank, values, setValues, kept, marks, locked } = useGapAttempt({
    activity,
    versionId,
    setFooter,
    setSheet,
    advance,
    type: 'gaps',
    mode,
    lines: view.lines,
    items: view.items,
    bank: view.bank,
    ...(profile ? { checkLabel: SAVE_PROFILE_LABEL, correctTitle: PROFILE_CREATED_TITLE } : {}),
  });

  const title = (
    <RenderedText
      style={styles.title}
      accessibilityRole="header"
      text={view.title}
      vars={context.vars}
      pronoun={context.pronoun}
    />
  );
  const gaps = (
    <GapFill
      lines={lines}
      mode={mode}
      bank={bank}
      values={values}
      onChange={setValues}
      marks={marks}
      kept={kept}
      disabled={locked}
    />
  );
  const prompt = view.prompt ? (
    <RenderedText style={styles.prompt} text={view.prompt} vars={context.vars} pronoun={context.pronoun} />
  ) : null;

  if (profile) {
    return (
      <View style={styles.body} testID="gaps-activity">
        <ModeTag label="FINAL CHALLENGE" />
        <Card testID="gaps-profile">
          <View style={styles.sheet}>
            {title}
            {prompt}
            {gaps}
          </View>
        </Card>
        <Text style={styles.origin} testID="gaps-origin">
          {PROFILE_ORIGIN}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.body} testID="gaps-activity">
      <ModeTag label="FILL IN THE GAPS" />
      {title}
      {prompt}
      {gaps}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  prompt: { ...typography.body, color: color.mutedStrong },
  sheet: { gap: spacing[4] },
  origin: { ...typography.caption, color: color.mutedStrong },
});
