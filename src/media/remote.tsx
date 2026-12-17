// Mídia remota (8.6): as imagens enviadas pelo Painel (`source: remote` no
// catálogo da API) chegam ao App só pela URL que vem com a visão: o campo
// `media` (`{mediaKey: {url}}`) do Estágio, do resumo da Unidade, dos Badges do
// perfil e dos `newBadges` das respostas. Quem recebe a visão põe esse campo num
// `RemoteMediaProvider`; o `MediaImage` procura a chave primeiro no registro
// local e depois aqui. Os provedores se somam: um de dentro acrescenta chaves ao
// de fora (e vence nas repetidas).
import { createContext, useContext, useState, type ReactNode } from 'react';

/** `mediaKey → url` das imagens remotas à vista. */
export type RemoteMediaMap = ReadonlyMap<string, string>;

const EMPTY: RemoteMediaMap = new Map();

const RemoteMediaContext = createContext<RemoteMediaMap>(EMPTY);

/**
 * Só endereços que uma imagem pode ter: `https:` (o bucket), `data:image/png` e `data:image/jpeg`
 * (o mock) e, só em desenvolvimento, `http:` (a API local, `/media-local`). Outro esquema, e o
 * `data:image/svg+xml`, é ignorado.
 */
const URL_OK = /^(https:\/\/|data:image\/(png|jpeg);)/i;
const DEV_URL_OK = /^http:\/\//i;

/** O endereço vale para uma imagem remota (`dev`: o `__DEV__`, trocável nos testes). */
export function remoteUrlOk(url: string, dev: boolean = __DEV__): boolean {
  return URL_OK.test(url) || (dev && DEV_URL_OK.test(url));
}

/**
 * Junta os campos `media` das visões (`{mediaKey: {url}}`), na ordem: o último vence. Tolerante: um
 * campo ausente ou malformado, uma entrada sem `url` ou com outro esquema, ficam de fora.
 */
export function remoteMediaOf(...sources: unknown[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const source of sources) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    for (const [key, entry] of Object.entries(source as Record<string, unknown>)) {
      const url = entry && typeof entry === 'object' ? (entry as { url?: unknown }).url : undefined;
      if (typeof url === 'string' && remoteUrlOk(url.trim())) map.set(key, url.trim());
    }
  }
  return map;
}

/** As URLs de `media` somadas às de fora (as de `media` vencem). */
function merged(outer: RemoteMediaMap, media: readonly unknown[]): RemoteMediaMap {
  const own = remoteMediaOf(...media);
  return own.size === 0 ? outer : outer.size === 0 ? own : new Map([...outer, ...own]);
}

/** As duas listas têm os mesmos objetos, na mesma ordem. */
function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** As URLs das imagens remotas das visões em `media`, somadas às do provedor de fora. */
export function RemoteMediaProvider({ media, children }: { media: readonly unknown[]; children: ReactNode }) {
  const outer = useContext(RemoteMediaContext);
  // A chave são os objetos `media` (os das respostas do cache mudam só quando a resposta muda),
  // não a lista, que é nova a cada render e muda de tamanho (os Badges do player).
  const [memo, setMemo] = useState(() => ({ outer, media, value: merged(outer, media) }));
  let value = memo.value;
  if (memo.outer !== outer || !sameItems(memo.media, media)) {
    // O padrão "guardar do render anterior" do React: recalcula só quando um objeto muda.
    value = merged(outer, media);
    setMemo({ outer, media, value });
  }
  return <RemoteMediaContext.Provider value={value}>{children}</RemoteMediaContext.Provider>;
}

/** A URL da imagem remota `mediaKey`, ou `undefined` (chave sem URL). */
export function useRemoteMediaUrl(mediaKey: string): string | undefined {
  return useContext(RemoteMediaContext).get(mediaKey);
}
