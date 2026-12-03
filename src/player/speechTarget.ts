// A frase da Fala com as escolhas do Aluno (história 3.6, AD-8): função pura,
// com a mesma regra do `SpeechTargets.java` da API. A frase exibida é a
// primeira entrada de `personalized` que se aplica ao Aluno ou, se nenhuma, o
// `target` (a reserva genérica, que nunca usa escolhas). A regra de aplicação
// é a do `personalized.ts`, comum às Lacunas (3.7).
import type { components } from '../api/schema';
import type { ContentText, RenderVars } from '../renderer/render';
import type { Pronoun } from '../visitor/types';
import { personalizedApplies } from './personalized';

type SpeechPersonalized = components['schemas']['SpeechPersonalized'];

/** O que a escolha precisa da Fala: a reserva e as personalizadas. */
export type SpeechSentences = { target: ContentText; personalized?: readonly SpeechPersonalized[] | null };

/** A frase escolhida e se ela veio de `personalized` (a linha "Built from your choices."). */
export type ChosenSpeech = { text: ContentText; personalized: boolean };

/**
 * A frase exibida ao Aluno: a primeira personalizada que se aplica ou, se
 * nenhuma, o `target`. O Visitante sem Variáveis fica com o `target`, a não ser
 * por uma entrada sem escolha nem `whenLikes`.
 */
export function chooseSpeechTarget(
  activity: SpeechSentences,
  vars: RenderVars | null | undefined,
  pronoun: Pronoun | null | undefined,
): ChosenSpeech {
  for (const entry of activity.personalized ?? []) {
    if (personalizedApplies(entry.target, entry.whenLikes, vars, pronoun))
      return { text: entry.target, personalized: true };
  }
  return { text: activity.target, personalized: false };
}
