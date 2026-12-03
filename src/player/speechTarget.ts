// A frase da Fala com as escolhas do Aluno (história 3.6, AD-8): função pura,
// com a mesma regra do `SpeechTargets.java` da API. A frase exibida é a
// primeira entrada de `personalized` que se aplica ao Aluno ou, se nenhuma, o
// `target` (a reserva genérica, que nunca usa escolhas).
import type { components } from '../api/schema';
import { chooseVariant, type ContentText, type RenderVars } from '../renderer/render';
import { AVATAR_PREFIX, LIKES_PREFIX } from '../renderer/useRenderVars';
import type { Pronoun } from '../visitor/types';

type SpeechPersonalized = components['schemas']['SpeechPersonalized'];

/** O que a escolha precisa da Fala: a reserva e as personalizadas. */
export type SpeechSentences = { target: ContentText; personalized?: readonly SpeechPersonalized[] | null };

/** A frase escolhida e se ela veio de `personalized` (a linha "Built from your choices."). */
export type ChosenSpeech = { text: ContentText; personalized: boolean };

/** O valor de `{likes.<item>}` quando o Aluno marcou I LIKE. */
const LIKE = 'like';

// O mesmo padrão do `render.ts` e do Java (`\{([^{}\s]+)}`).
const PLACEHOLDER = /\{([^{} \t\n\x0B\f\r]+)\}/g;

function has(vars: RenderVars | null | undefined, key: string): boolean {
  return !!vars && Object.prototype.hasOwnProperty.call(vars, key) && typeof vars[key] === 'string';
}

/**
 * A entrada se aplica quando, com `whenLikes`, `likes.<whenLikes>` vale `like`
 * e todo `{avatar.*}` e `{likes.*}` da variante do pronome tem valor. Variante
 * ausente (conteúdo fora do schema) não se aplica.
 */
function applies(entry: SpeechPersonalized, vars: RenderVars | null | undefined, pronoun: Pronoun | null | undefined) {
  if (entry.whenLikes != null && vars?.[`${LIKES_PREFIX}${entry.whenLikes}`] !== LIKE) return false;
  let text: string;
  try {
    text = chooseVariant(entry.target, pronoun);
  } catch {
    return false;
  }
  for (const match of text.matchAll(PLACEHOLDER)) {
    const name = match[1]!;
    if ((name.startsWith(AVATAR_PREFIX) || name.startsWith(LIKES_PREFIX)) && !has(vars, name)) return false;
  }
  return true;
}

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
    if (applies(entry, vars, pronoun)) return { text: entry.target, personalized: true };
  }
  return { text: activity.target, personalized: false };
}
