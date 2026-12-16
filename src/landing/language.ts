// O idioma da página pública (6.6), guardado no aparelho: abre em inglês na
// primeira visita e, depois, no último idioma escolhido. O idioma do navegador
// não é lido. A chave fica fora da loja do Visitante (`fluveny:visitor:`): o App
// não a lê, e o sair (2.3) não a apaga. Sem `localStorage`, ou com ele lançando
// (modo privado, bloqueado), a troca vale só na visita, sem erro e sem Sentry.
import { DEFAULT_LANDING_LANG, LANDING_LANGS, type LandingLang } from './copy';

export const LANDING_LANG_KEY = 'fluveny:landing:lang';

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): KeyValue | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function isLandingLang(value: unknown): value is LandingLang {
  return typeof value === 'string' && (LANDING_LANGS as readonly string[]).includes(value);
}

/** O idioma guardado; sem nada, com valor desconhecido ou com o storage falhando, o inglês. */
export function readLandingLang(storage: KeyValue | undefined = defaultStorage()): LandingLang {
  try {
    const stored = storage?.getItem(LANDING_LANG_KEY);
    return isLandingLang(stored) ? stored : DEFAULT_LANDING_LANG;
  } catch {
    return DEFAULT_LANDING_LANG;
  }
}

/** Guarda a escolha para a próxima visita; se o storage falhar, ela vale só nesta. */
export function saveLandingLang(lang: LandingLang, storage: KeyValue | undefined = defaultStorage()): void {
  try {
    storage?.setItem(LANDING_LANG_KEY, lang);
  } catch {
    // Sem onde guardar: a página segue no idioma escolhido até fechar.
  }
}
