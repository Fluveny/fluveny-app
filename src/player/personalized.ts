// A regra de aplicação das respostas montadas com as escolhas do Aluno
// (`personalized`), comum à Fala (3.6) e às Lacunas (3.7), como o
// `SpeechTargets.applies` da API: função pura.
import { chooseVariant, type ContentText, type RenderVars } from '../renderer/render';
import { AVATAR_PREFIX, LIKES_PREFIX } from '../renderer/useRenderVars';
import type { Pronoun } from '../visitor/types';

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
export function personalizedApplies(
  text: ContentText,
  whenLikes: string | null | undefined,
  vars: RenderVars | null | undefined,
  pronoun: Pronoun | null | undefined,
): boolean {
  if (whenLikes != null && vars?.[`${LIKES_PREFIX}${whenLikes}`] !== LIKE) return false;
  let chosen: string;
  try {
    chosen = chooseVariant(text, pronoun);
  } catch {
    return false;
  }
  for (const match of chosen.matchAll(PLACEHOLDER)) {
    const name = match[1]!;
    if ((name.startsWith(AVATAR_PREFIX) || name.startsWith(LIKES_PREFIX)) && !has(vars, name)) return false;
  }
  return true;
}
