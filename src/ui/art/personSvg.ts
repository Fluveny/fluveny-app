// Retratos das opções do Guess Who (história 3.1), desenho próprio do time no
// molde de Alex: chapado, sem contorno, com as cores da marca dos tokens e as
// demais (pele, cabelo) da ilustração. A 3.1 entrega só a arte de teste
// (`test-person`), usada nos mocks e nos testes; as sete personagens do Guess
// Who chegam na 3.8.
import { color } from '../tokens';

export const PERSON_VIEWBOX = { width: 120, height: 120 } as const;

/** Uma pessoa de teste: busto em camiseta turquesa sobre fundo azul-claro. */
export const TEST_PERSON_XML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g stroke="none"><rect width="120" height="120" rx="16" fill="${color.blueLt}"/><path d="M18 120 C20 94 38 84 60 83 C82 84 100 94 102 120 Z" fill="${color.teal}"/><path d="M52 70 h16 v16 c0 6 -16 6 -16 0z" fill="#C98A62"/><ellipse cx="60" cy="52" rx="22" ry="25" fill="#E0A882"/><path d="M37 50 C36 30 48 22 61 22 C76 22 86 32 83 50 C78 40 70 36 60 37 C50 37 42 42 37 50 Z" fill="#3B2A20"/><circle cx="52" cy="54" r="3" fill="${color.ink}"/><circle cx="68" cy="54" r="3" fill="${color.ink}"/><path d="M53 64 C57 68 63 68 67 64" fill="none" stroke="${color.ink}" stroke-width="3" stroke-linecap="round"/></g></svg>`;
