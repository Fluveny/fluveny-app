import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { styles as listStyles } from './PanelContentDrafts';
import { NO_PROBLEMS, PROBLEMS_TITLE, problemsCount } from './PanelContentUnit';

// A coluna das pendências e o layout comuns às páginas com formulário do editor: a da Atividade
// (8.4) e a das Expressões e Badges da Unidade (8.7).

/** Uma pendência do formulário: o ponteiro no valor do formulário, a mensagem e a regra da API. */
export type FormProblem = { pointer: string; message: string; rule: string };

/** O texto de uma pendência no leitor de tela: a mensagem e o campo (rótulo pt-BR) para onde ela leva. */
export const problemLinkLabel = (problem: { message: string }, field: string | null) =>
  `${problem.message} Ir para ${field ? `o campo ${field}` : 'o topo do formulário'}.`;

/**
 * Uma lista de pendências, à direita do formulário: o título, o contador e, com `onOpen`, cada uma
 * como link. Por padrão o link leva ao campo do `pointer` (`labelOf` dá o rótulo do campo); `linkLabel`
 * e `detail` trocam o rótulo do leitor e a linha de baixo (a lista das Atividades, 8.7).
 */
export function Problems<P extends FormProblem>({
  problems,
  onOpen,
  labelOf,
  prefix,
  listLabel,
  title = PROBLEMS_TITLE,
  linkLabel,
  detail,
}: {
  problems: readonly P[];
  onOpen?: (problem: P) => void;
  labelOf: (pointer: string) => string | null;
  prefix: string;
  listLabel: string;
  title?: string;
  linkLabel?: (problem: P) => string;
  detail?: (problem: P) => string | null;
}) {
  const below = (problem: P) => (detail ? detail(problem) : problem.pointer || null);
  return (
    <View style={editorLayout.problems} testID={`${prefix}-problems`}>
      <Text style={editorLayout.section} accessibilityRole="header">
        {title}
      </Text>
      <Text style={problems.length ? editorLayout.count : listStyles.muted} testID={`${prefix}-problems-count`}>
        {problems.length ? problemsCount(problems.length) : NO_PROBLEMS}
      </Text>
      <View role="list" aria-label={listLabel} style={editorLayout.problemList}>
        {problems.map((problem, index) => (
          <View key={`${problem.pointer}${problem.rule}${index}`} role="listitem" style={editorLayout.problem}>
            {onOpen ? (
              <Pressable
                {...focusRingProps()}
                accessibilityRole="link"
                accessibilityLabel={
                  linkLabel ? linkLabel(problem) : problemLinkLabel(problem, labelOf(problem.pointer))
                }
                onPress={() => onOpen(problem)}
                style={editorLayout.problemLink}
                testID={`${prefix}-problem-${index}`}
              >
                <Text style={editorLayout.problemText}>{problem.message}</Text>
                {below(problem) ? <Text style={listStyles.key}>{below(problem)}</Text> : null}
              </Pressable>
            ) : (
              <>
                <Text style={listStyles.text}>{problem.message}</Text>
                {below(problem) ? <Text style={listStyles.key}>{below(problem)}</Text> : null}
              </>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** O layout das páginas com formulário: cabeçalho, barra de ações, colunas, formulário e pendências. */
export const editorLayout = StyleSheet.create({
  header: { gap: spacing[1] },
  heading: { ...typography.title, color: color.ink },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  section: { ...typography.item, color: color.ink },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing[6] },
  form: {
    flexGrow: 3,
    flexBasis: 480,
    padding: spacing[6],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  side: { flexGrow: 1, flexBasis: 260, gap: spacing[4] },
  problems: {
    flexGrow: 1,
    flexBasis: 260,
    gap: spacing[3],
    padding: spacing[4],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  count: { ...typography.bodyStrong, color: color.redDk },
  problemList: { gap: spacing[2] },
  problem: { paddingTop: spacing[2], borderTopWidth: size.border, borderTopColor: color.line },
  problemLink: { gap: spacing[1], minHeight: size.touchMin, justifyContent: 'center', borderRadius: rounded.sm },
  problemText: { ...typography.body, color: color.blue, textDecorationLine: 'underline' },
});
