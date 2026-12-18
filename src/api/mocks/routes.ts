// Respostas mockadas da API (EXPO_PUBLIC_API_MOCK=1), tipadas pelo contrato
// (schema.d.ts). O tipo exige uma resposta para cada rota e método do contrato:
// rota nova no `api:sync` sem mock aqui falha o tsc, e o routes.test.ts confere
// o mesmo contra o openapi.json.
//
// Só a visão do aluno: Atividade mockada usa os tipos `*StudentView`, nunca a
// Atividade com resposta e justificativa (campos `x-fluveny-secret` da API). O
// teste falha se algum mock trouxer um campo que só existe fora da StudentView.
// A exceção é a da API: o Resultado da Tentativa traz `expected` e o
// `justification` do `ItemResult` (no Acerto e no reveal). O gabarito fica só
// aqui, no corretor do mock; o App nunca corrige.
//
// Recibos (1.12): como a API, a primeira Tentativa ou conclusão de cada
// `(deviceId, activityKey)` volta com um `receipt` falso e opaco; o reenvio do
// mesmo `attemptId` com o mesmo Resultado devolve o mesmo recibo; o reveal sem
// Tentativa do aparelho é `409 ATTEMPT_REQUIRED`.
//
// Diálogo (1.13): o Estágio abre com um Diálogo que pergunta o nome e o país
// (UX-DR122). Como a API, cada Tipo aceita a sua conclusão: o `dialogue`, só
// `VIEWED`; o resto é `409 COMPLETION_NOT_ALLOWED`.
//
// Expressões Úteis (1.14): depois do Diálogo vêm os Cartões de expressões e a
// Expressão Útil destacada, que também aceitam `VIEWED`. A Unidade traz as
// Expressões Úteis que eles e a última Escolha usam (`[[rótulo|chave]]`).
//
// Associar (1.16): antes da Fala, um `match` de três pares com um distrator e
// `{name}` numa resposta; o corretor segue o `Grader.match` da API. Sem
// conclusão: o Associar só termina corrigido.
//
// Lacunas (1.17): antes da Fala, um `gaps` do banco (com um distrator) e um
// digitado (com `{name}` numa resposta aceita); o corretor segue o
// `Grader.gaps` da API. Sem conclusão, como o Associar.
//
// Resposta Livre (1.18): depois das Lacunas, um `free` com `{name}` na
// resposta-modelo. A conclusão `VIEWED` devolve a `modelAnswer` (também na
// repetição, sem recibo); a Tentativa é o Extra Help, corrigido pelas lacunas
// do banco, com `extraHelp: true`. O gabarito (resposta-modelo e respostas
// aceitas) fica só aqui.
//
// Grammar Time (1.19): antes da Fala, um `grammar` com `{name}` e uma frase
// com variantes de pronome em `used`. Aceita `VIEWED`, como os expositivos.
//
// Fim do Estágio (1.20): o Estágio traz a frase `completion` com `{name}`, e a
// rota dos eventos do Visitante responde 202 sem corpo, com as validações da
// API (corpo fechado, `deviceId` UUID, Atividade do Estágio no ACTIVITY_STARTED).
//
// Cadastro (2.1): `POST /auth/signup` responde 201 (`MOCK_CREATED`) com as
// regras da API (corpo fechado, senha, data, 18 anos, e-mail repetido) e
// abre uma sessão só na memória do mock: some ao recarregar, porque o mock não
// grava cookie. No Android (`X-Fluveny-Client: android`), devolve um
// `sessionToken` falso e confere o Bearer; no web, a sessão vale para qualquer
// requisição. `GET`/`PATCH /students/me` sem sessão dão 401.
//
// Confirmação de e-mail (2.2): o cadastro e o reenvio emitem um token de uso
// único (`mockConfirmationToken()` devolve o último); `POST
// /account/email-confirmation` confirma com ele, com ou sem sessão, e token
// desconhecido ou já usado dá 410. O reenvio (`POST
// /students/me/email-confirmation`) responde 202, ou 409 com o e-mail já
// confirmado; `forceMockResend` força o 409 ou o 429.
//
// Entrar e sair (2.3): o mock guarda a senha de cada conta (só na memória). `POST
// /auth/login` confere e-mail e senha (401 `INVALID_CREDENTIALS` igual para os
// dois), conta desativada (`deactivateMockAccount`) só com a senha certa dá 403,
// e `forceMockLogin('LOGIN_THROTTLED')` força o 429; o sucesso abre a sessão como
// o cadastro. `POST /auth/logout` responde 204 sempre (`MOCK_NO_CONTENT`) e
// encerra a sessão do mock se ela for a da requisição.
//
// Progresso do Aluno (2.4): as rotas `/students/me/attempts`, `attempts/reveal`,
// `completions` e `events` exigem a sessão do mock (401 sem ela), têm corpo
// fechado (o `deviceId` dá 400) e nunca trazem recibo. Como a API, a primeira
// Tentativa ou conclusão de cada conta e Atividade é gravada; o reenvio do mesmo
// `attemptId` devolve o XP gravado, e outro `attemptId`, 0. O reveal sem registro
// é `409 ATTEMPT_REQUIRED`, e a conclusão segue o `COMPLETION_NOT_ALLOWED` do
// Visitante. `GET /students/me/progress` soma o `xpTotal` a cada leitura.
// `resetMockStudentRecords()` esquece o Progresso (testes).
//
// Recuperação de senha (2.8): `POST /auth/password-recovery` responde 202 sempre,
// para e-mail cadastrado ou não; só conta ativa com o e-mail confirmado recebe um
// token de uso único (`mockPasswordResetToken()` devolve o último), e
// `forceMockRecovery('TOO_MANY_REQUESTS')` força o 429. `POST /auth/password-reset`
// responde 204 (`MOCK_NO_CONTENT`): senha fora da regra dá 400 sem gastar o
// token; token desconhecido ou usado, 410. O sucesso troca a senha, apaga os
// tokens da conta e encerra a sessão do mock dessa conta. O perfil traz
// `emailConfirmationOverdue`: `true` só sem confirmar e depois de
// `markMockConfirmationOverdue(email)` (os 7 dias, que o mock não conta).
//
// Definir senha da equipe (4.1): `POST /auth/password-setup` responde 204
// (`MOCK_NO_CONTENT`) com o token de uso único de uma conta convidada; senha fora
// da regra dá 400 sem gastar o token; token desconhecido ou usado, 410
// `ACCOUNT_SETUP_LINK_INVALID`. O mock nasce com o token `MOCK_ACCOUNT_SETUP_TOKEN`
// (abra `/definir-senha?token=mock-definir-senha` no web), e
// `seedMockAccountSetup()` emite outro (testes).
//
// Entrada da equipe (4.2): o mock nasce com `admin@fluveny.local` (ADMIN) e
// `criador@fluveny.local` (CONTENT_CREATOR), ativos e com o e-mail confirmado,
// as duas com a senha falsa `MOCK_STAFF_PASSWORD` (só deste mock, nunca da API).
// `POST /auth/staff/login` segue o login do Aluno: conta de Aluno ou desconhecida
// e senha errada dão o mesmo 401, conta desativada (`deactivateMockStaff`) só com
// a senha certa dá 403, e o `forceMockLogin` vale para os dois. A sessão da equipe
// é separada da do Aluno e troca a outra, como o cookie único do navegador;
// `GET /staff/me` devolve a equipe da sessão (401 sem ela; 403 com a do Aluno).
// `expireMockStaffSession()` encerra a sessão por fora. A recuperação de senha
// também emite token para a equipe (`mockPasswordResetToken()`), e a redefinição
// troca a senha e encerra a sessão dessa conta.
//
// Contas da equipe (4.3): `GET /team/accounts` lista a equipe do mock (com `id` e
// `status`), na ordem de nome e e-mail; `POST /team/accounts` cria a conta
// `INVITED` (201, `MOCK_CREATED`; e-mail de qualquer conta, 409 `EMAIL_TAKEN`) e
// emite um token de definição de senha; `POST .../{id}/deactivate` e
// `.../{id}/reactivate` respondem 204 (`MOCK_NO_CONTENT`), com `409
// SELF_DEACTIVATION`, `409 LAST_ACTIVE_ADMIN` e `404` como na API. Todas só com
// a sessão de um Administrador (401 sem sessão, 403 de outro papel). Com a conta
// desativada (pela rota ou por `deactivateMockStaff`), a sessão dela passa a dar
// 401 `ACCOUNT_DEACTIVATED` em `GET /staff/me` e nas rotas da equipe; reativada,
// a sessão antiga não volta (401 `UNAUTHENTICATED`). O nome vale até 60
// caracteres depois de aparar as pontas.
//
// Indicadores de uso (5.1): `GET /metrics/usage` e `.../export` só com a sessão
// de um Administrador; o período segue a API (`AAAA-MM-DD`, `from` até `to`,
// `to` até hoje em São Paulo, até 366 dias; senão 400 `VALIDATION_FAILED`). Os
// números são fixos por dia do período (para a troca de período aparecer) e a
// planilha é o CSV da API (BOM, `;`, vírgula decimal), com os rótulos da tela.
// `setMockUsageEmpty(true)` zera os números; `forceMockUsage(code)` faz as duas
// rotas responderem o erro.
//
// Indicadores de conteúdo (5.2): `GET /metrics/content?unitKey=` com a sessão
// de qualquer conta da equipe (401 sem ela, 403 com a do Aluno); `unitKey`
// vazio, 400 `VALIDATION_FAILED`. A `unit-1` tem números fixos para quatro
// Atividades da Versão publicada da Prévia e a `pv-old-key`, que saiu dela; as
// outras Atividades ficam sem eventos. `setMockContentEmpty(true)` devolve a
// lista vazia; `forceMockContent(problem)` faz a rota responder o erro.
//
// Painel (2.5): `GET /students/me/dashboard` é calculado, a cada leitura, dos
// registros do Aluno da sessão (401 sem ela): a `unit-1` com o `stage-1` e o
// `choice-variants` (cada um `COMPLETED` com todas as Atividades registradas;
// o primeiro que falta é o `CURRENT`, e o seguinte, `LOCKED`), o `next` na
// primeira Atividade sem registro, a média dos `GRADED` e a `unit-2` "em
// breve", sem Estágios.
//
// Conclusão da Unidade (3.9): com os dois Estágios cobertos, o painel (e o
// resumo) grava uma vez a conclusão e o Badge `MOCK_UNIT_BADGE` ("Campus
// Explorer"): `completed: true`, `badgeCount: 1` e a `unit-2` com `locked:
// false`. `GET /students/me/units/{unitKey}/summary` dá o resumo (409
// `UNIT_NOT_COMPLETED` antes; 404 fora da `unit-1` e da `unit-2`), e `GET
// /students/me/badges`, os Badges e o `catalog`. Badges (3.15, 3.16): o
// catálogo `MOCK_BADGE_CATALOG` (Unidade, `stage-1`, primeira Fala e um Acerto
// na primeira) é avaliado na primeira gravação da Tentativa ou da conclusão, e
// os novos vêm em `newBadges` (o Visitante também, sem gravar nada). A pesquisa (3.10): `GET` e `POST
// /students/me/survey`, uma resposta por conta (409 `SURVEY_ALREADY_ANSWERED`). A exclusão da conta apaga os três. `forceMockStageLocked(true)` faz a Tentativa, o
// reveal e a conclusão do Aluno responderem `409 STAGE_LOCKED`, sem gravar nada.
// `addMockOptionalActivity(activityKey)` (3.8) faz de conta que essa Atividade
// entrou depois da conclusão: o Estágio 1 conclui sem ela e, enquanto ela não
// tem registro, o painel a traz em `optionalNext`.
//
// Conta (2.9): `PATCH /students/me` grava nome, país e pronomes (ausente não
// muda, `null` limpa). `POST /students/me/password` (204) e `POST
// /students/me/email` (202, grava o `pendingEmail` e emite um token de uso
// único, `mockEmailChangeToken()`) conferem a senha atual (400
// `CURRENT_PASSWORD_INVALID`); e-mail de outra conta (`seedMockAccount`) dá 409.
// `POST /account/email-change/confirm` (204) troca o e-mail; token desconhecido
// ou usado, 410; e-mail tomado antes, 409. `PUT /students/me/dialogue-answers`
// (204) grava o campo que o Diálogo pergunta; `PUT /students/me/avatar-choices`
// (204, 3.2) grava as escolhas do Avatar, como a API. `forceMockAccount` força
// o 429.
//
// Exclusão da conta (2.10): `POST /students/me/deletion` (204) confere a senha
// atual (400 `CURRENT_PASSWORD_INVALID`), apaga a conta e encerra a sessão.
// `forceMockAccount` força o 429; `forceMockDeletion` força o 503
// `ACCOUNT_DELETION_FAILED` ou o 404 (conta já excluída), sem apagar nada.
//
// Leitura (3.3): o Estágio `choice-variants` abre com o diário de Alex
// (`MOCK_READING_DIARY`, com `{name}`, variantes de pronome, uma Expressão Útil
// e a assinatura), seguido de uma Escolha, e traz os cartazes
// (`MOCK_READING_POSTERS`, a arte `test-person` e uma chave fora do registro) e
// o dicionário (`MOCK_READING_DICTIONARY`). A `reading` aceita `VIEWED`.
//
// Swipe (3.4): o `MOCK_SWIPE` (coffee, tea, cake, orangeJuice, sandwich) fica
// no fim do Estágio `choice-variants`. `PUT /students/me/swipe-choices` (204)
// grava os gostos no `likes` do perfil, como a API: exatamente os `itemKey` do
// Swipe, cada um com `like` ou `dislike`, merge por item. O `swipe` aceita
// `VIEWED`.
//
// Build a Sentence (3.5): o `MOCK_BUILD` ("I don't like cake." com dois blocos
// que sobram) fica no fim do Estágio `choice-variants`. O corretor segue o
// `Grader.build` da API: os `blockKey` na ordem, sem repetir nem bloco
// desconhecido, lista não vazia; certo quando o texto dos blocos, juntos por
// espaço, tem as palavras de uma forma aceita (normalização das Lacunas). Um
// Item, com a `activityKey`; o `expected` é uma montagem da primeira forma
// aceita. Sem conclusão: o `build` só termina corrigido.
//
// Diagrama de Venn (3.11): o `MOCK_VENN` (coffee, tea, cake e sandwich, os
// itens do `MOCK_SWIPE`; Alex gosta de coffee e cake) fica depois do
// `MOCK_BUILD` no Estágio `choice-variants`. O corretor segue o `Grader.venn`
// da API: um Item por item, na ordem do conteúdo; a área certa sai do gosto de
// Alex e do `likes.<swipeItemKey>` do Aluno (só `like` conta; `dislike`, sem
// valor e o Visitante contam como não gosta); item fora das áreas é "nenhum
// dos dois". Item desconhecido ou repetido e área fora do `enum` dão `400
// INVALID_ANSWER`; lista vazia vale. O `expected` traz as áreas certas, sem os
// itens fora. Sem conclusão: o `venn` só termina corrigido.
//
// Falas com escolhas (3.6): o Estágio `choice-variants` termina com a Fala da
// recepcionista (`MOCK_SPEECH_RECEPTIONIST`, `{avatar.hair}`) e a da cafeteria
// (`MOCK_SPEECH_COFFEE`, `whenLikes` coffee/tea, `listener: barista` e
// `expressions`). O corretor segue o `Grader.speech` da API: aceita o alvo, as
// alternativas e todas as personalizadas, renderizadas com as Variáveis do
// Aluno (avatar e gostos do perfil; o Visitante não tem nenhuma), e o
// `expected` é a frase escolhida, crua.
//
// Perfil acadêmico final (3.7): a Lacuna `profile` (`MOCK_GAPS_PROFILE`: nome,
// cabelo, olhos e um gosto) fecha o Estágio `choice-variants`. O corretor das
// Lacunas segue o `Grader.gapItems` da API: as entradas de `personalized` que
// se aplicam ao Aluno (a regra da Fala) valem no lugar do `accepted`, que fica
// de reserva para quem não tem a escolha (e para o Visitante). A Resposta
// Livre `MOCK_FREE_LIKES` traz o mesmo `personalized` no Extra Help.
import mockCountries from '../../player/countries.json';
import { personalizedApplies } from '../../player/personalized';
import { chooseSpeechTarget } from '../../player/speechTarget';
import { pronounOf } from '../../auth/student';
import { chooseVariant, renderPlain } from '../../renderer/render';
import { USAGE_GROUPS } from '../../staff/usage';
import mockEditorSchema from './editor-schema.json';
import mockUnit1Content from './unit-1-unit-content.json';
import type { components, paths } from '../schema';
import { isAtMost } from '../semver';

export const MOCK_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type Method = (typeof MOCK_METHODS)[number];

type Json<R> = R extends { content: { 'application/json': infer B } } ? B : never;

/** Um corpo que não é JSON (a planilha CSV, 5.1): o texto, o `Content-Type` e outros cabeçalhos. */
export class MockText {
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;

  constructor(body: string, headers: Readonly<Record<string, string>>) {
    this.body = body;
    this.headers = headers;
  }
}

/** O corpo de texto de uma resposta `text/csv`. */
type Text<R> = R extends { content: { 'text/csv': unknown } } ? MockText : never;

/**
 * O corpo JSON de uma rota que responde 200 ou 201 conforme o caso (gerar versão, 8.9: 201 com
 * versão nova, 200 com a que já existia): o `mockResponse` usa o `status` daqui.
 */
export class MockStatus<B = unknown> {
  readonly body: B;
  readonly status: 200 | 201;

  constructor(body: B, status: 200 | 201) {
    this.body = body;
    this.status = status;
  }
}

/** O `MockStatus` de uma operação que tem as duas respostas, 200 e 201. */
type Either<R> = R extends { 200: infer S; 201: unknown } ? MockStatus<Json<S>> : never;

/** Corpo da resposta de sucesso (200 ou 201) da operação; `202` e `204` sem corpo são `undefined`. */
type SuccessBody<O> = O extends { responses: infer R }
  ? R extends { 200: infer S }
    ? Json<S> | Text<S> | Either<R>
    : R extends { 201: infer S }
      ? Json<S>
      : R extends { 202: unknown }
        ? undefined
        : R extends { 204: unknown }
          ? undefined
          : never
  : never;

/**
 * O `GET` responde na hora; os outros métodos podem ler o corpo da requisição
 * (assíncrono). Um erro da API é um `MockProblem` lançado pelo mock.
 */
export type MockRoutes = {
  [P in keyof paths]: {
    [M in Method as paths[P][M] extends { responses: unknown } ? M : never]: M extends 'get'
      ? (request: Request) => SuccessBody<paths[P][M]>
      : (request: Request) => SuccessBody<paths[P][M]> | Promise<SuccessBody<paths[P][M]>>;
  };
};

/** Erro da API no mock: os handlers o devolvem como problem+json com o `code`. */
export class MockProblem extends Error {
  readonly status: number;
  readonly code: string;
  /** A lista `problems` do corpo, quando a API manda uma (`422 DRAFT_HAS_PROBLEMS`, 8.9). */
  readonly problems?: readonly unknown[];

  constructor(status: number, code: string, problems?: readonly unknown[]) {
    super(`mock ${status} ${code}`);
    this.name = 'MockProblem';
    this.status = status;
    this.code = code;
    if (problems !== undefined) this.problems = problems;
  }
}

/** O corpo problem+json de um `MockProblem`, como a API manda. */
export function problemBody(problem: MockProblem) {
  return {
    type: `urn:fluveny:problem:${problem.code}`,
    title: problem.code,
    status: problem.status,
    code: problem.code,
    ...(problem.problems === undefined ? {} : { problems: problem.problems }),
  };
}

const VERSION_ID = 'sha256:0000000000000000000000000000000000000000000000000000000000000001';

// Uma Unidade com um Estágio de um Diálogo, os Cartões, a Expressão Útil, três
// Escolhas, o Associar, as duas Lacunas, a Resposta Livre, o Grammar Time e a
// Fala (o player percorre 1 de 12 a 12 de 12), e a Unit 2 "em breve" (sem
// Estágios). A primeira Escolha tem 3 itens (Resultado "n de 3 itens"); as
// outras, um só.
const unit1 = { unitKey: 'unit-1', order: 1, title: 'Unit 1', comingSoon: false, versionId: VERSION_ID };
const unit2 = {
  unitKey: 'unit-2',
  order: 2,
  title: 'Unit 2',
  comingSoon: true,
  versionId: 'sha256:0000000000000000000000000000000000000000000000000000000000000002',
};

type ContentText = components['schemas']['ContentText'];
type ChoiceView = components['schemas']['ChoiceActivityStudentView'];
type DialogueView = components['schemas']['DialogueActivityStudentView'];
type CardsView = components['schemas']['CardsActivityStudentView'];
type ExpressionView = components['schemas']['ExpressionActivityStudentView'];
type SpeechView = components['schemas']['SpeechActivityStudentView'];
type MatchView = components['schemas']['MatchActivityStudentView'];
type GapsView = components['schemas']['GapsActivityStudentView'];
type GapsPersonalized = components['schemas']['GapsPersonalized'];
type FreeView = components['schemas']['FreeActivityStudentView'];
type GrammarView = components['schemas']['GrammarActivityStudentView'];
type AvatarView = components['schemas']['AvatarActivityStudentView'];
type ReadingView = components['schemas']['ReadingActivityStudentView'];
type SwipeView = components['schemas']['SwipeActivityStudentView'];
type BuildView = components['schemas']['BuildActivityStudentView'];
type VennView = components['schemas']['VennActivityStudentView'];
type VennArea = components['schemas']['VennPlacement']['area'];
type ActivityView =
  | ChoiceView
  | DialogueView
  | CardsView
  | ExpressionView
  | SpeechView
  | MatchView
  | GapsView
  | FreeView
  | GrammarView
  | AvatarView
  | ReadingView
  | SwipeView
  | BuildView
  | VennView;
type UsefulExpression = components['schemas']['UsefulExpressionStudentView'];
type AttemptResult = components['schemas']['AttemptResult'];
type NewBadge = components['schemas']['NewBadge'];
type CompletionResult = components['schemas']['CompletionResult'];

/** Uma alternativa com imagem (Guess Who, 3.1): a chave do registro local e o texto alternativo. */
type MockImage = { mediaKey: string; alt: string };

/** Um item do mock: as alternativas, a certa (a primeira com ✓) e a justificativa. */
type MockItem = {
  question: ContentText;
  /** `[optionKey, texto]` ou, com imagem, `[optionKey, texto ou null, imagem]`; a certa é `correct`. */
  options: ([string, string] | [string, string | null, MockImage])[];
  correct: string;
  justification: ContentText;
};

/** Gabarito do mock, privado a este módulo: só o corretor do mock o lê. */
const answerKey = new Map<
  string,
  { xp: number; items: Map<string, { correct: string; justification: ContentText }> }
>();

function choice(
  activityKey: string,
  title: string,
  items: MockItem[],
  prompt?: string,
  variant?: ChoiceView['variant'],
): ChoiceView {
  const xp = 10;
  answerKey.set(activityKey, {
    xp,
    items: new Map(
      items.map((item, i) => [`${activityKey}-${i + 1}`, { correct: item.correct, justification: item.justification }]),
    ),
  });
  return {
    activityKey,
    type: 'choice',
    ...(variant === undefined ? {} : { variant }),
    title,
    ...(prompt === undefined ? {} : { prompt }),
    xp,
    items: items.map((item, i) => ({
      itemKey: `${activityKey}-${i + 1}`,
      question: item.question,
      options: item.options.map(([optionKey, text, image]) => ({
        optionKey,
        ...(text === null ? {} : { text }),
        ...(image === undefined ? {} : { mediaKey: image.mediaKey, alt: image.alt }),
      })),
    })),
  };
}

/** O Diálogo que abre o Estágio: Alex se apresenta e pergunta o nome e o país. */
const meetAlex: DialogueView = {
  activityKey: 'meet-alex-dialogue',
  type: 'dialogue',
  title: 'Meet Alex',
  lines: [
    { lineKey: 'hi', speaker: 'Alex', text: "Hi! I'm Alex. Welcome to my room!" },
    { lineKey: 'ask-name', speaker: 'Alex', text: "What's your name?", ask: 'name' },
    { lineKey: 'nice', speaker: 'Alex', text: 'Nice to meet you, {name}!' },
    { lineKey: 'ask-country', speaker: 'Alex', text: 'Where are you from?', ask: 'country' },
    { lineKey: 'cool', speaker: 'Alex', text: "{country}? Cool! Let's start." },
  ],
};

/** Os Cartões de expressões (1.14): três blocos de cumprimentos, com os textos do protótipo (`s1-cards`). */
const greetingCards: CardsView = {
  activityKey: 'greetings-cards',
  type: 'cards',
  title: 'Greetings & Introductions',
  blocks: [
    {
      blockKey: 'saying-hello',
      emoji: '👋',
      title: 'Saying hello',
      items: [
        { itemKey: 'hi', text: 'Hi! / Hello!' },
        { itemKey: 'hey-there', text: 'Hey there!' },
        { itemKey: 'good-morning', text: 'Good morning! / Morning!' },
        { itemKey: 'good-evening', text: 'Good evening!' },
      ],
    },
    {
      blockKey: 'introducing-yourself',
      emoji: '🙋',
      title: 'Introducing yourself',
      items: [
        { itemKey: 'im-name', text: "Hi, I'm {name}." },
        { itemKey: 'my-names', text: "Hey, my name's {name}." },
      ],
    },
    {
      blockKey: 'being-polite',
      emoji: '🤝',
      title: 'Being polite',
      items: [
        { itemKey: 'nice-to-meet-you', text: 'Nice to meet you.' },
        { itemKey: 'pleasure', text: "It's a pleasure to meet you." },
        { itemKey: 'how-are-you-doing', text: 'How are you doing?' },
        { itemKey: 'hows-it-going', text: "How's it going?" },
      ],
    },
  ],
};

/** A Expressão Útil destacada (1.14), com a frase do protótipo (`s1-new`). */
const newHere: ExpressionView = {
  activityKey: 'new-here-expression',
  type: 'expression',
  title: 'Alex is new here',
  speaker: 'Alex',
  sentence: "Hi, I'm Alex. [[I'm new here|im-new-here]]!",
};

/** As Expressões Úteis da Unidade que o Estágio usa. */
const usefulExpressions: UsefulExpression[] = [
  {
    expressionKey: 'im-new-here',
    term: "I'm new here",
    meaning:
      "Used to say that you have recently arrived in a place, group or situation and don't know the people well yet.",
    examples: ["Sorry, I'm new here.", "I'm new here, so I don't know anyone yet."],
  },
  {
    expressionKey: 'nice-to-meet-you',
    term: 'Nice to meet you',
    meaning: 'Used when you meet someone for the first time.',
    examples: ['Hi, {name}! Nice to meet you.', 'Nice to meet you too!'],
  },
  {
    expressionKey: 'can-i-have',
    term: 'Can I have',
    meaning: 'A polite way to ask for something, like food or a drink.',
    examples: ['Can I have a coffee, please?', 'Can I have the menu?'],
  },
  {
    expressionKey: 'please',
    term: 'please',
    meaning: 'A polite word you add when you ask for something.',
    examples: ['Tea, please.', 'Can I have the menu, please?'],
  },
];

/** A conclusão que cada Tipo aceita, como o `LearningActivityTypes.allowsCompletion` da API. */
const ALLOWED_COMPLETION: Partial<Record<ActivityView['type'], string>> = {
  dialogue: 'VIEWED',
  cards: 'VIEWED',
  expression: 'VIEWED',
  speech: 'SKIPPED',
  free: 'VIEWED',
  grammar: 'VIEWED',
  avatar: 'VIEWED',
  reading: 'VIEWED',
  swipe: 'VIEWED',
};

type SpeechPersonalized = components['schemas']['SpeechPersonalized'];

/** Gabarito da Fala no mock: o alvo, as personalizadas, as formas aceitas (cruas) e o XP. */
type SpeechKey = { xp: number; target: string; personalized: SpeechPersonalized[]; forms: ContentText[] };
const speechKey = new Map<string, SpeechKey>();

/** Os campos opcionais da Fala com escolhas (3.6). */
type SpeechExtras = Pick<SpeechView, 'listener' | 'expressions'> & { personalized?: SpeechPersonalized[] };

function speech(
  activityKey: string,
  title: string,
  prompt: string,
  target: string,
  alternatives: string[],
  extras: SpeechExtras = {},
): SpeechView {
  const xp = 10;
  const personalized = extras.personalized ?? [];
  speechKey.set(activityKey, {
    xp,
    target,
    personalized,
    forms: [target, ...alternatives, ...personalized.map((entry) => entry.target)],
  });
  return { activityKey, type: 'speech', title, prompt, target, ...extras, xp };
}

/** As contrações mais comuns, expandidas dos dois lados (a lista da API é maior). */
const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am',
  "you're": 'you are',
  "it's": 'it is',
  "name's": 'name is',
  "what's": 'what is',
  "that's": 'that is',
};

/** As palavras que contam: sem placeholder, minúsculas, sem pontuação, contrações expandidas. */
function speechWords(text: string): string[] {
  return text
    .replace(/\{[^{}\s]+\}/g, ' ')
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .trim()
    .split(/ +/)
    .flatMap((word) => (CONTRACTIONS[word] ?? word).split(' '))
    .map((word) => word.replace(/'/g, ''))
    .filter(Boolean);
}

/** Acerto com ao menos 80% das palavras de alguma forma, em qualquer ordem (multiconjunto). */
function speechMatches(transcript: string, forms: string[]): boolean {
  const said = new Map<string, number>();
  for (const word of speechWords(transcript)) said.set(word, (said.get(word) ?? 0) + 1);
  return forms.some((form) => {
    const expected = speechWords(form);
    if (expected.length === 0) return false;
    const counts = new Map<string, number>();
    for (const word of expected) counts.set(word, (counts.get(word) ?? 0) + 1);
    let found = 0;
    for (const [word, count] of counts) found += Math.min(count, said.get(word) ?? 0);
    return found * 5 >= expected.length * 4;
  });
}

/** Um par do Associar no mock: a fala, a resposta certa e a justificativa (que pode faltar). */
type MockPair = { itemKey: string; line: ContentText; correct: string; justification?: ContentText };

/** Gabarito do Associar no mock, privado a este módulo: as respostas conhecidas e o par certo de cada fala. */
const matchKey = new Map<
  string,
  { xp: number; responses: Set<string>; items: Map<string, { correct: string; justification?: ContentText }> }
>();

function match(
  activityKey: string,
  title: string,
  prompt: string,
  pairs: MockPair[],
  responses: [string, ContentText][],
): MatchView {
  const xp = 9;
  matchKey.set(activityKey, {
    xp,
    responses: new Set(responses.map(([responseKey]) => responseKey)),
    items: new Map(
      pairs.map((pair) => [
        pair.itemKey,
        {
          correct: pair.correct,
          ...(pair.justification === undefined ? {} : { justification: pair.justification }),
        },
      ]),
    ),
  });
  return {
    activityKey,
    type: 'match',
    title,
    prompt,
    xp,
    items: pairs.map((pair) => ({ itemKey: pair.itemKey, line: pair.line })),
    responses: responses.map(([responseKey, text]) => ({ responseKey, text })),
  };
}

/** O Associar (1.16), com as falas do `s1-speech-bubbles` da API: três pares e um distrator. */
const speechBubbles = match(
  'speech-bubbles-match',
  'Match the Speech Bubbles',
  "Match each of Alex's lines to your answer.",
  [
    {
      itemKey: 'speech-bubbles-hi',
      line: "Hi! I'm Alex. What's your name?",
      correct: 'hi-alex',
      justification: 'We answer **Hi** with our name.',
    },
    { itemKey: 'speech-bubbles-nice', line: '[[Nice to meet you|nice-to-meet-you]]!', correct: 'nice-too' },
    {
      itemKey: 'speech-bubbles-from',
      line: 'Where are you from?',
      correct: 'from-country',
      justification: "To say where you're from, use **I am from**.",
    },
  ],
  [
    ['hi-alex', "Hi Alex! I'm {name}."],
    ['nice-too', '**Nice to meet you** too!'],
    ['from-country', 'I am from {country}.'],
    ['goodbye', 'Goodbye!'],
  ],
);

/**
 * Uma lacuna no mock: as respostas aceitas (a primeira vai no `expected`), a
 * justificativa e as montadas com as escolhas do Aluno (3.7), que, quando
 * alguma se aplica, tomam o lugar das aceitas.
 */
type MockGap = { itemKey: string; accepted: string[]; justification?: ContentText; personalized?: GapsPersonalized[] };

/** Gabarito das Lacunas no mock, privado a este módulo: as lacunas, na ordem. */
const gapsKey = new Map<string, { xp: number; items: MockGap[] }>();

function gaps(
  activityKey: string,
  title: string,
  prompt: string,
  lines: ContentText[],
  items: MockGap[],
  bank?: [string, ContentText][],
  profile = false,
): GapsView {
  const xp = 6;
  gapsKey.set(activityKey, { xp, items });
  return {
    activityKey,
    type: 'gaps',
    ...(profile ? { profile } : {}),
    title,
    prompt,
    mode: bank ? 'bank' : 'typed',
    lines,
    items: items.map((item) => ({ itemKey: item.itemKey })),
    ...(bank ? { bank: bank.map(([wordKey, text]) => ({ wordKey, text })) } : {}),
    xp,
  };
}

/** As Lacunas do banco (1.17): duas lacunas e um distrator ("is"). */
const gapsBank = gaps(
  'gaps-bank',
  'Complete the Gaps',
  'Tap the words to complete.',
  ['Hi! I ___ Alex.', 'Nice to ___ you!'],
  [
    { itemKey: 'gaps-bank-am', accepted: ['am'], justification: 'Com **I**, usamos **am**.' },
    { itemKey: 'gaps-bank-meet', accepted: ['meet'] },
  ],
  [
    ['am', 'am'],
    ['meet', 'meet'],
    ['is', 'is'],
  ],
);

/** As Lacunas digitadas (1.17), com o nome do aluno numa resposta aceita. */
const gapsTyped = gaps(
  'gaps-typed',
  'Complete the Gaps',
  'Type the missing words.',
  ['Hi Alex! ___ {name}.', 'My name is ___.'],
  [
    { itemKey: 'gaps-typed-im', accepted: ["I'm", 'I am'], justification: "To say your name, use **I'm**." },
    { itemKey: 'gaps-typed-name', accepted: ['{name}'], justification: 'Your name goes here.' },
  ],
);

/** Gabarito da Resposta Livre no mock, privado a este módulo: a resposta-modelo e o Extra Help. */
const freeKey = new Map<string, { modelAnswer: ContentText; xp: number; items: MockGap[] }>();

function free(
  activityKey: string,
  title: string,
  prompt: string,
  modelAnswer: ContentText,
  extraHelp: { prompt?: string; lines: ContentText[]; items: MockGap[]; bank: [string, ContentText][] },
): FreeView {
  const xp = 6;
  freeKey.set(activityKey, { modelAnswer, xp, items: extraHelp.items });
  return {
    activityKey,
    type: 'free',
    title,
    prompt,
    extraHelp: {
      ...(extraHelp.prompt ? { prompt: extraHelp.prompt } : {}),
      lines: extraHelp.lines,
      items: extraHelp.items.map((item) => ({ itemKey: item.itemKey })),
      bank: extraHelp.bank.map(([wordKey, text]) => ({ wordKey, text })),
    },
    xp,
  };
}

/** A Resposta Livre (1.18), com o nome do aluno na resposta-modelo e o Extra Help de duas lacunas. */
const aboutYou = free(
  'about-you-free',
  'Your answer',
  "Hi! I'm Alex. What's your name, and where are you from?",
  "Hi Alex! I'm {name}. I'm from {country}.",
  {
    prompt: 'Tap the words to complete.',
    lines: ['Hi Alex! ___ {name}.', "I'm ___ {country}."],
    items: [
      { itemKey: 'about-you-im', accepted: ["I'm", 'I am'], justification: "To say your name, use **I'm**." },
      { itemKey: 'about-you-from', accepted: ['from'], justification: 'To say your country, use **from**.' },
    ],
    bank: [
      ['im', "I'm"],
      ['from', 'from'],
      ['is', 'is'],
    ],
  },
);

/** As palavras de uma lacuna: a normalização da Fala, mas os tokens (`{name}`) ficam como palavras. */
function gapWords(text: string): string[] {
  return text
    .split(/(\{[^{}\s]+\})/)
    .flatMap((piece) => (/^\{[^{}\s]+\}$/.test(piece) ? [piece.toLowerCase()] : speechWords(piece)));
}

/** A Fala (1.15) que fecha o Estágio, com o alvo da API (`s1-your-turn`). */
const yourTurn = speech('your-turn-speech', "It's your turn", 'Introduce yourself to Alex.', "Hi Alex, I'm {name}.", [
  'Hello Alex, my name is {name}.',
]);

/**
 * O Grammar Time (1.19), no molde do fixture da API
 * (`grammar-student-view-full.json`), sem o `[[…|chave]]` da regra.
 */
const verbToBe: GrammarView = {
  activityKey: 'verb-to-be-grammar',
  type: 'grammar',
  title: 'Verb to be',
  used: [
    { sentenceKey: 'my-name', form: 'is', sentence: 'My name **is** {name}.' },
    {
      sentenceKey: 'from-canada',
      form: { he: 'is', she: 'is', they: 'are' },
      sentence: {
        he: 'He **is** from Canada.',
        she: 'She **is** from Canada.',
        they: 'They **are** from Canada.',
      },
    },
  ],
  rules: [
    { ruleKey: 'am', form: 'am', use: 'only with I', example: 'I **am** a student.' },
    { ruleKey: 'is', form: 'is', use: 'with he, she and it', example: '{name} **is** from {country}.' },
    { ruleKey: 'are', form: 'are', use: 'with you, we and they', example: 'You **are** from Canada.' },
  ],
  examples: [
    { exampleKey: 'alex', text: "I'm Alex. My name **is** Alex." },
    {
      exampleKey: 'pronoun',
      text: { he: 'He **is** my friend.', she: 'She **is** my friend.', they: 'They **are** my friends.' },
    },
  ],
};

const stage1Activities: ActivityView[] = [
  meetAlex,
  greetingCards,
  newHere,
  choice(
    'greeting-choice',
    'Choose the greeting',
    [
      {
        question: 'How do you greet someone in the morning?',
        options: [
          ['good-morning', 'Good morning'],
          ['good-night', 'Good night'],
        ],
        correct: 'good-morning',
        justification: '**Good morning** is the greeting until noon.',
      },
      {
        question: "It's late and you're going to bed. What do you say?",
        options: [
          ['good-morning', 'Good morning!'],
          ['good-night', 'Good night!'],
        ],
        correct: 'good-night',
        justification: '**Good night** is for saying goodbye at night.',
      },
      {
        question: 'Alex asks "How are you?". What do you answer?',
        options: [
          ['im-from-brazil', "I'm from Brazil."],
          ['im-fine', "I'm fine, thanks!"],
          ['nice-to-meet-you', 'Nice to meet you!'],
        ],
        correct: 'im-fine',
        justification: '"How are you?" asks how you feel: **I\'m fine, thanks!**',
      },
    ],
    'Pick the best answer for each one, {name}.',
  ),
  choice('name-choice', 'Say your name, {name}', [
    {
      question: 'How do you tell someone your name?',
      options: [
        ['im-julia', "I'm Júlia."],
        ['im-from-brazil', "I'm from Brazil."],
      ],
      correct: 'im-julia',
      justification: "Use **I'm** + your name, {name}.",
    },
  ]),
  choice('nice-to-meet-you-choice', 'Nice to meet you', [
    {
      question: 'Alex says "[[Nice to meet you|nice-to-meet-you]]!". What do you answer?',
      options: [
        ['nice-to-meet-you-too', 'Nice to meet you too!'],
        ['good-night', 'Good night!'],
      ],
      correct: 'nice-to-meet-you-too',
      justification: 'Answer with **Nice to meet you too!**',
    },
  ]),
  speechBubbles,
  gapsBank,
  gapsTyped,
  aboutYou,
  verbToBe,
  yourTurn,
];

/**
 * O Avatar (3.2), parecido com o fixture da API (`avatar-student-view-full.json`), mas não
 * igual: a `activityKey` e a frase dos olhos são outras.
 */
export const MOCK_AVATAR: AvatarView = {
  activityKey: 'build-your-avatar',
  type: 'avatar',
  title: 'Build your avatar',
  features: [
    {
      field: 'skinTone',
      label: 'Skin tone · My skin is…',
      sentence: 'My skin is {avatar.skinTone}.',
      options: [{ value: 'light' }, { value: 'light brown' }, { value: 'brown' }, { value: 'dark' }],
    },
    {
      field: 'height',
      label: 'Height · I am…',
      sentence: 'I am {avatar.height}.',
      options: [{ value: 'short' }, { value: 'medium height' }, { value: 'tall' }],
    },
    {
      field: 'hair',
      label: 'Hair · My hair is…',
      sentence: 'My hair is {avatar.hair}.',
      options: [{ value: 'short and black' }, { value: 'curly' }, { value: 'long and blond' }],
    },
    {
      field: 'eyes',
      label: 'Eyes · My eyes are…',
      sentence: 'My eyes are {avatar.eyes}.',
      options: [{ value: 'brown' }, { value: 'blue' }, { value: 'green' }],
    },
  ],
  paragraph: {
    title: 'Describe yourself',
    text: 'My name is {name}. I am {avatar.height}. My skin is {avatar.skinTone}, my hair is {avatar.hair} and my eyes are {avatar.eyes}.',
  },
};

/**
 * A Leitura em texto corrido (3.3): o diário de Alex, parecido com a fixture da API
 * (`reading-student-view-full.json`), com `{name}`, variantes de pronome, uma
 * Expressão Útil da Unidade e a assinatura.
 */
export const MOCK_READING_DIARY: ReadingView = {
  activityKey: 'alex-diary',
  type: 'reading',
  title: "Alex's Diary",
  paragraphs: [
    'Dear Diary, today was my first day in college.',
    {
      he: 'I met my roommate, {name}. He is from {country}. [[Nice to meet you|nice-to-meet-you]]!',
      she: 'I met my roommate, {name}. She is from {country}. [[Nice to meet you|nice-to-meet-you]]!',
      they: 'I met my roommate, {name}. They are from {country}. [[Nice to meet you|nice-to-meet-you]]!',
    },
    'Tomorrow I want to visit the library.',
  ],
  signature: 'Alex',
};

/** A Leitura em cartazes (3.3): três pessoas, a arte de teste e uma chave fora do registro. */
export const MOCK_READING_POSTERS: ReadingView = {
  activityKey: 'campus-posters',
  type: 'reading',
  title: 'People on campus',
  posters: [
    {
      posterKey: 'poster-sam',
      name: 'Sam',
      text: 'Sam is a freshman. He is from Canada and he wants to be a teacher.',
      mediaKey: 'test-person',
      alt: 'A young man with short brown hair and a teal T-shirt.',
      attribution: 'Illustration: Fluveny',
    },
    {
      posterKey: 'poster-maya',
      name: 'Maya',
      text: 'Maya is a sophomore. She is from Japan and she studies music.',
      mediaKey: 'mock-unknown',
      alt: 'A woman with long black hair.',
    },
    {
      posterKey: 'poster-leo',
      name: 'Leo',
      text: 'Leo is a junior. He is from Brazil and he likes coffee.',
      mediaKey: 'test-person',
      alt: 'A smiling student with short brown hair.',
    },
  ],
};

/** A Leitura em dicionário (3.3): profissões em verbetes. */
export const MOCK_READING_DICTIONARY: ReadingView = {
  activityKey: 'jobs-dictionary',
  type: 'reading',
  title: 'Jobs',
  entries: [
    {
      entryKey: 'engineer',
      term: 'Engineer',
      meaning: 'A person who designs and builds machines, roads or systems.',
      examples: ['Alex wants to be an engineer.'],
    },
    {
      entryKey: 'teacher',
      term: 'Teacher',
      meaning: 'A person who teaches at a school or college.',
      examples: ['Mrs. Wilson is a teacher.', '{name}, is your teacher nice?'],
    },
  ],
};

/** Um cartão do Swipe (3.4) com as frases no molde "I like …" / "I don't like …". */
const swipeItem = (itemKey: string, label: string) => ({
  itemKey,
  label,
  likeSentence: `I like ${label}.`,
  dislikeSentence: `I don't like ${label}.`,
});

/** O Swipe (3.4): cinco comidas e bebidas do Coffee Break. */
export const MOCK_SWIPE: SwipeView = {
  activityKey: 'coffee-break-swipe',
  type: 'swipe',
  title: 'What do you like?',
  instruction: 'Do you like it?',
  menuTitle: 'Your menu',
  items: [
    swipeItem('coffee', 'coffee'),
    swipeItem('tea', 'tea'),
    swipeItem('cake', 'cake'),
    swipeItem('orangeJuice', 'orange juice'),
    swipeItem('sandwich', 'sandwiches'),
  ],
};

/** Gabarito do Build a Sentence no mock (3.5), privado a este módulo. */
const buildKey = new Map<
  string,
  { xp: number; blocks: Map<string, string>; accepted: string[]; justification?: ContentText }
>();

function build(
  activityKey: string,
  title: string,
  prompt: string,
  blocks: [string, string][],
  leftOver: number,
  accepted: string[],
  justification?: ContentText,
): BuildView {
  const xp = 8;
  buildKey.set(activityKey, { xp, blocks: new Map(blocks), accepted, justification });
  return {
    activityKey,
    type: 'build',
    title,
    prompt,
    blocks: blocks.map(([blockKey, text]) => ({ blockKey, text })),
    leftOver,
    xp,
  };
}

/** O Build a Sentence (3.5): "I don't like cake.", com "likes" e "tea" sobrando. */
export const MOCK_BUILD = build(
  'coffee-break-build',
  'What does Alex not like?',
  'Tap the words in order to build the sentence.',
  [
    ['i', 'I'],
    ['dont', "don't"],
    ['like', 'like'],
    ['cake', 'cake'],
    ['likes', 'likes'],
    ['tea', 'tea'],
  ],
  2,
  ["I don't like cake."],
  "We use **don't** before the verb: **I don't like** cake.",
);

/** Gabarito do Diagrama de Venn no mock (3.11), privado a este módulo: o gosto de Alex e a justificativa por item. */
const vennKey = new Map<
  string,
  { xp: number; items: Map<string, { swipeItemKey: string; alexLikes: boolean; justification?: ContentText }> }
>();

/** Um item do Venn do mock: as quatro frases de comparação, no molde da fixture da API. */
type MockVennItem = { itemKey: string; swipeItemKey: string; label: string; plural?: string; alexLikes: boolean };

function venn(activityKey: string, title: string, prompt: string, items: MockVennItem[]): VennView {
  const xp = 20;
  vennKey.set(activityKey, {
    xp,
    items: new Map(
      items.map(({ itemKey, swipeItemKey, label, plural, alexLikes }) => [
        itemKey,
        {
          swipeItemKey,
          alexLikes,
          justification: `Alex said: "I ${alexLikes ? 'like' : "don't like"} ${plural ?? label}."`,
        },
      ]),
    ),
  });
  return {
    activityKey,
    type: 'venn',
    title,
    prompt,
    items: items.map(({ itemKey, swipeItemKey, label, plural }) => {
      const thing = plural ?? label;
      return {
        itemKey,
        swipeItemKey,
        label,
        sentences: {
          both: `We both like ${thing}.`,
          student: `I like ${thing}, but Alex doesn't.`,
          alex: `Alex likes ${thing}, but I don't.`,
          neither: `I don't like ${thing}, and Alex doesn't either.`,
        },
      };
    }),
    xp,
  };
}

/** O Diagrama de Venn (3.11), como a fixture `venn-activity-full` da API: Alex gosta de coffee e cake. */
export const MOCK_VENN = venn('s3-compare', 'Alex and you', 'Tap an item, then tap the area where it goes.', [
  { itemKey: 's3-cmp-coffee', swipeItemKey: 'coffee', label: 'coffee', alexLikes: true },
  { itemKey: 's3-cmp-tea', swipeItemKey: 'tea', label: 'tea', alexLikes: false },
  { itemKey: 's3-cmp-cake', swipeItemKey: 'cake', label: 'cake', alexLikes: true },
  { itemKey: 's3-cmp-sub', swipeItemKey: 'sandwich', label: 'sandwich', plural: 'sandwiches', alexLikes: false },
]);

/**
 * A Fala da recepcionista (3.6): a frase montada com o cabelo do Avatar e a
 * reserva sem escolha, para quem não tem a Variável.
 */
export const MOCK_SPEECH_RECEPTIONIST = speech(
  'front-desk-speech',
  "It's your turn!",
  'Say hello to the receptionist.',
  'Nice to meet you.',
  [],
  {
    listener: 'receptionist',
    personalized: [{ target: 'My hair is {avatar.hair}.' }],
  },
);

/** O pedido na cafeteria (3.6): a bebida do Swipe, com o painel de expressões. */
export const MOCK_SPEECH_COFFEE = speech(
  'coffee-order-speech',
  "It's your turn!",
  'Order something you like.',
  'A coffee, please.',
  [],
  {
    listener: 'barista',
    personalized: [
      { whenLikes: 'tea', target: 'Tea, please.' },
      { whenLikes: 'coffee', target: 'Coffee, please.' },
    ],
    expressions: ['[[Can I have|can-i-have]] a tea?', 'A coffee, [[please|please]].'],
  },
);

/**
 * O perfil acadêmico final (3.7, UX-DR91): a ficha com o nome (o `{name}` do
 * banco e o "Alex" distrator), o cabelo e os olhos do Avatar e um gosto do
 * Swipe. O banco traz todas as opções do `MOCK_AVATAR` e do `MOCK_SWIPE` usadas
 * aqui; as `accepted` são a reserva de quem não tem a escolha.
 */
export const MOCK_GAPS_PROFILE = gaps(
  'student-profile-gaps',
  'Student profile',
  'Complete your profile with your choices.',
  ['My name is ___.', 'My hair is ___.', 'My eyes are ___.', 'I like ___.'],
  [
    { itemKey: 'profile-name', accepted: ['{name}'] },
    {
      itemKey: 'profile-hair',
      accepted: ['short and black', 'curly', 'long and blond'],
      personalized: [{ accepted: '{avatar.hair}' }],
    },
    { itemKey: 'profile-eyes', accepted: ['brown', 'blue', 'green'], personalized: [{ accepted: '{avatar.eyes}' }] },
    {
      itemKey: 'profile-like',
      accepted: ['coffee', 'tea', 'cake'],
      personalized: [
        { whenLikes: 'coffee', accepted: 'coffee' },
        { whenLikes: 'tea', accepted: 'tea' },
        { whenLikes: 'cake', accepted: 'cake' },
      ],
    },
  ],
  [
    ['me', '{name}'],
    ['alex', 'Alex'],
    ['short-and-black', 'short and black'],
    ['curly', 'curly'],
    ['long-and-blond', 'long and blond'],
    ['brown', 'brown'],
    ['blue', 'blue'],
    ['green', 'green'],
    ['coffee', 'coffee'],
    ['tea', 'tea'],
    ['cake', 'cake'],
  ],
  true,
);

/**
 * A Resposta Livre com um gosto do Swipe no Extra Help (3.7): o "I like ___."
 * com `personalized` por `whenLikes`, e o `accepted` de reserva.
 */
export const MOCK_FREE_LIKES = free('likes-free', 'Your answer', 'What do you like?', 'I like coffee.', {
  prompt: 'Tap the word to complete.',
  lines: ['I like ___.'],
  items: [
    {
      itemKey: 'likes-free-like',
      accepted: ['coffee', 'tea'],
      personalized: [
        { whenLikes: 'coffee', accepted: 'coffee' },
        { whenLikes: 'tea', accepted: 'tea' },
      ],
    },
  ],
  bank: [
    ['coffee', 'coffee'],
    ['tea', 'tea'],
    ['cake', 'cake'],
  ],
});

/**
 * O Estágio só do mock com os Tipos do Épico 3: as variantes da Escolha (3.1),
 * o Avatar (3.2), a Leitura (3.3, o diário seguido de uma Escolha), o Swipe
 * (3.4), o Build a Sentence (3.5), as Falas com escolhas (3.6), o Extra Help
 * com escolhas e o perfil acadêmico final (3.7), para vê-los no web. Fica em `GET /units/unit-1` e,
 * desde a 3.9, no painel, como o último Estágio da Unidade (concluí-lo conclui a
 * Unidade); abre como Aluno em `/player?unidade=unit-1&estagio=choice-variants`. O Guess Who usa a
 * arte de teste (`test-person`) e uma chave fora do registro, que mostra o `alt`.
 */
export const CHOICE_VARIANTS_STAGE_KEY = 'choice-variants';
/**
 * A imagem remota do mock (8.6): uma opção do Guess Who do `choice-variants` usa esta chave, que
 * não está no registro do App; a URL vem no `media` do Estágio (um PNG de 64×64 em `data:`).
 */
export const MOCK_REMOTE_MEDIA_KEY = 'image-mock-person';
export const MOCK_REMOTE_MEDIA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAtUlEQVR42u3Yuw2AMAxFUe8/BTWTMAodbAAt4hOQErD9uJLLFPd0dmycltRjAAAAAAAAAAAAAABoAeahu5rogEL6Swz7vr6twVzqGxrMq76VwRzrmxh+D6isrzcAAAAAAAAArBLJAem3UYV7QOEiU7iJFX4l+NgCAAAAgLNHfec1AFzrnxjUAe71twZpQJD6skEXEKq+YBAFBKy/MigCwtafGuQAweuPBi1AivqdQQiQqH5rWAF90NuJ6Hj6KwAAAABJRU5ErkJggg==';
const CHOICE_VARIANTS_TITLE = 'Choice variants';
/** O `media` do Estágio `choice-variants` (8.6): a URL da imagem remota que a opção usa. */
const CHOICE_VARIANTS_MEDIA: Record<string, { url: string }> = {
  [MOCK_REMOTE_MEDIA_KEY]: { url: MOCK_REMOTE_MEDIA_URL },
};
const choiceVariantActivities: ActivityView[] = [
  MOCK_READING_DIARY,
  choice(
    'qa-choice',
    'Questions and answers',
    [
      {
        question: 'Where is Alex from?',
        options: [
          ['usa', "He's from the USA."],
          ['brazil', "He's from Brazil."],
          ['japan', "He's from Japan."],
          ['canada', "He's from Canada."],
        ],
        correct: 'usa',
        justification: 'Alex is **from the USA**.',
      },
    ],
    'Read the question and choose the answer, {name}.',
    'qa',
  ),
  choice(
    'true-false-choice',
    'True or false?',
    [
      {
        question: 'Alex is a freshman.',
        options: [
          ['true', 'True'],
          ['false', 'False'],
        ],
        correct: 'true',
        justification: 'Alex **is** a freshman at college.',
      },
      {
        question: 'Alex wants to be a doctor.',
        options: [
          ['true', 'True'],
          ['false', 'False'],
        ],
        correct: 'false',
        justification: 'Alex wants to be **an engineer**.',
      },
      {
        question: 'Alex has a sister.',
        options: [
          ['true', 'True'],
          ['false', 'False'],
        ],
        correct: 'true',
        justification: 'Alex **has** a sister.',
      },
    ],
    'Read each sentence and choose TRUE or FALSE.',
    'truefalse',
  ),
  choice(
    'guess-who-choice',
    'Guess who',
    [
      {
        question: 'He has short brown hair. Who is he?',
        options: [
          [
            'test-person',
            null,
            { mediaKey: 'test-person', alt: 'A young man with short brown hair and a teal T-shirt.' },
          ],
          ['unknown-person', 'Someone else', { mediaKey: 'mock-unknown', alt: 'A woman with long black hair.' }],
          [
            'remote-person',
            null,
            { mediaKey: MOCK_REMOTE_MEDIA_KEY, alt: 'A person with light skin and a teal T-shirt, from the Panel.' },
          ],
        ],
        correct: 'test-person',
        justification: 'He has **short brown hair**.',
      },
    ],
    undefined,
    'guesswho',
  ),
  MOCK_READING_POSTERS,
  MOCK_READING_DICTIONARY,
  MOCK_AVATAR,
  MOCK_SWIPE,
  MOCK_BUILD,
  MOCK_VENN,
  MOCK_SPEECH_RECEPTIONIST,
  MOCK_SPEECH_COFFEE,
  MOCK_FREE_LIKES,
  MOCK_GAPS_PROFILE,
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A primeira Tentativa ou conclusão de um aparelho numa Atividade, como a `visitor_attempts` da API. */
type FirstRecord = { attemptId: string; outcome: string; resultPct: number; receipt: string; xp: number };
const firstRecords = new Map<string, FirstRecord>();
/** Recibos já migrados num cadastro (2.6): não migram de novo. */
const usedReceipts = new Set<string>();
let receiptSeq = 0;

/**
 * Grava, como a rota do Visitante, a primeira resposta de um aparelho numa
 * Atividade com `xp` e devolve o recibo (testes da migração, 2.6).
 */
export function seedMockVisitorRecord(deviceId: string, activityKey: string, xp: number, resultPct = 100): string {
  return receiptFor(deviceId, activityKey, `seed-${activityKey}`, 'GRADED', resultPct, xp)!;
}

/** Esquece as Tentativas e conclusões gravadas (testes). */
export function resetMockVisitorRecords() {
  firstRecords.clear();
  usedReceipts.clear();
}

/**
 * A primeira Tentativa ou conclusão do Aluno numa Atividade, como a
 * `activity_results` da API (2.4): o XP dela, o Resultado (só no `GRADED`) e o
 * tempo de estudo. Chave: e-mail e `activityKey`, na ordem de gravação.
 */
type StudentRecord = {
  activityKey: string;
  attemptId: string;
  outcome: 'GRADED' | 'VIEWED' | 'SKIPPED';
  resultPct?: number;
  xpAwarded: number;
  studyTimeMs: number;
};
const studentRecords = new Map<string, StudentRecord>();

/** Com `true`, as gravações do Aluno (Tentativa, reveal e conclusão) respondem `409 STAGE_LOCKED` (2.5). */
let forcedStageLocked = false;

/** Esquece o Progresso gravado dos Alunos do mock (testes). */
export function resetMockStudentRecords() {
  studentRecords.clear();
  unitCompletions.clear();
  studentBadges.clear();
  surveyResponses.clear();
  forcedStageLocked = false;
  optionalActivityKey = undefined;
}

/** A Atividade do Estágio 1 que o mock trata como nova depois da conclusão (3.8). */
let optionalActivityKey: string | undefined;

/** Faz de conta que `activityKey` entrou no Estágio 1 depois da conclusão; `undefined` desfaz. */
export function addMockOptionalActivity(activityKey: string | undefined) {
  optionalActivityKey = activityKey;
}

/**
 * Grava a primeira resposta de um Aluno numa Atividade, como as rotas dele
 * (testes do resumo e do refazer, 2.7).
 */
export function seedMockStudentRecord(
  email: string,
  record: Omit<StudentRecord, 'attemptId'> & { attemptId?: string },
): void {
  studentRecords.set(`${email}|${record.activityKey}`, { attemptId: `seed-${record.activityKey}`, ...record });
}

export function forceMockStageLocked(on: boolean) {
  forcedStageLocked = on;
}

/** O teto do `studyTimeMs` da API (24 h). */
const MAX_STUDY_TIME_MS = 86_400_000;

/**
 * Quem responde: o Visitante, pelo `deviceId` (recibo, 1.12), ou o Aluno da
 * sessão do mock, pelo e-mail (Progresso no servidor, 2.4).
 */
type Respondent =
  { kind: 'visitor'; deviceId: string | undefined } | { kind: 'student'; email: string; studyTimeMs: number };

/** Quem responde já tem a primeira Tentativa ou conclusão na Atividade (com `graded`, só uma Tentativa corrigida). */
function hasRecord(who: Respondent, activityKey: string, graded = false): boolean {
  const saved =
    who.kind === 'visitor'
      ? who.deviceId
        ? firstRecords.get(`${who.deviceId}|${activityKey}`)
        : undefined
      : studentRecords.get(`${who.email}|${activityKey}`);
  return saved !== undefined && (!graded || saved.outcome === 'GRADED');
}

/**
 * Grava a primeira resposta, como a API. O Visitante ganha o recibo (o XP é o
 * da correção, sempre). O Aluno ganha o XP só na primeira: o reenvio do mesmo
 * `attemptId` com o mesmo Resultado devolve o XP gravado; outra resposta, 0.
 */
function settle(
  who: Respondent,
  activityKey: string,
  attemptId: unknown,
  outcome: StudentRecord['outcome'],
  resultPct: number | undefined,
  xp: number,
): { receipt?: string; xpAwarded: number; newBadges?: NewBadge[] } {
  const first = !hasRecord(who, activityKey);
  if (who.kind === 'visitor') {
    const receipt = receiptFor(who.deviceId, activityKey, attemptId, outcome, resultPct ?? 0, xp);
    const newBadges = first ? mockNewBadges(who, activityKey) : [];
    return { ...(receipt ? { receipt } : {}), xpAwarded: xp, ...(newBadges.length ? { newBadges } : {}) };
  }
  const key = `${who.email}|${activityKey}`;
  const saved = studentRecords.get(key);
  if (!saved) {
    studentRecords.set(key, {
      activityKey,
      attemptId: attemptId as string,
      outcome,
      ...(resultPct === undefined ? {} : { resultPct }),
      xpAwarded: xp,
      studyTimeMs: who.studyTimeMs,
    });
    const newBadges = first ? mockNewBadges(who, activityKey) : [];
    return { xpAwarded: xp, ...(newBadges.length ? { newBadges } : {}) };
  }
  const same = saved.attemptId === attemptId && saved.outcome === outcome && saved.resultPct === resultPct;
  return { xpAwarded: same ? saved.xpAwarded : 0 };
}

/**
 * O Aluno das rotas `/students/me/*` do mock: sessão (senão 401), corpo fechado
 * (campo fora de `fields`, como o `deviceId`, é 400) e `studyTimeMs` inteiro de
 * 0 a 24 h.
 */
function studentRespondent(request: Request, body: Record<string, unknown> | null, fields: ReadonlySet<string>) {
  const student = mockStudentOf(request);
  if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !fields.has(key))) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  // A sequência (2.5): o Estágio travado é recusado antes de corrigir, sem gravar nada.
  if (forcedStageLocked) throw new MockProblem(409, 'STAGE_LOCKED');
  const ms = body.studyTimeMs;
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms < 0 || ms > MAX_STUDY_TIME_MS) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (typeof body.attemptId !== 'string' || !UUID.test(body.attemptId)) throw new MockProblem(400, 'VALIDATION_FAILED');
  // O refazer (2.7): `replay` é opcional e booleano; o mock não publica métricas, só valida.
  if (body.replay !== undefined && typeof body.replay !== 'boolean') throw new MockProblem(400, 'VALIDATION_FAILED');
  return { kind: 'student', email: student.email, studyTimeMs: ms } as const;
}

const STUDENT_ATTEMPT_FIELDS = new Set([
  'attemptId',
  'versionId',
  'activityKey',
  'type',
  'answer',
  'studyTimeMs',
  'replay',
]);
/** O reveal não aceita `replay` (o contrato não o tem nessa rota). */
const STUDENT_REVEAL_FIELDS = new Set(['attemptId', 'versionId', 'activityKey', 'type', 'answer', 'studyTimeMs']);
const STUDENT_COMPLETION_FIELDS = new Set([
  'attemptId',
  'versionId',
  'activityKey',
  'outcome',
  'studyTimeMs',
  'replay',
]);

/** `deviceId` do corpo: ausente vira `undefined`; fora do formato UUID, `400 VALIDATION_FAILED`. */
function deviceIdOf(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !UUID.test(value)) throw new MockProblem(400, 'VALIDATION_FAILED');
  return value;
}

/**
 * O recibo da regra da API: só a primeira por `(deviceId, activityKey)` gera um,
 * e o reenvio do mesmo `attemptId` com o mesmo Resultado o devolve de novo.
 */
function receiptFor(
  deviceId: string | undefined,
  activityKey: string,
  attemptId: unknown,
  outcome: string,
  resultPct: number,
  xp: number,
): string | undefined {
  if (!deviceId || typeof attemptId !== 'string') return undefined;
  const key = `${deviceId}|${activityKey}`;
  const saved = firstRecords.get(key);
  if (!saved) {
    receiptSeq += 1;
    // Falso e opaco: o App não decodifica, só guarda.
    const receipt = `v1.mock-${receiptSeq.toString(36)}-${Date.now().toString(36)}.unsigned`;
    firstRecords.set(key, { attemptId, outcome, resultPct, receipt, xp });
    return receipt;
  }
  return saved.attemptId === attemptId && saved.outcome === outcome && saved.resultPct === resultPct
    ? saved.receipt
    : undefined;
}

/**
 * Corretor do mock, com as regras do `grade()` da API: resposta que não cobre
 * todos os itens uma vez, com chaves conhecidas e o mesmo `type`, é `400
 * INVALID_ANSWER`; Atividade desconhecida, `404`. `expected` e as justificativas
 * só no Acerto ou no reveal; o reveal não dá XP.
 */
async function gradeAttempt(
  request: Request,
  reveal: boolean,
  as: 'visitor' | 'student' = 'visitor',
): Promise<{ data: AttemptResult }> {
  const body = (await request.json().catch(() => null)) as {
    attemptId?: unknown;
    deviceId?: unknown;
    activityKey?: unknown;
    type?: unknown;
    answer?: { type?: unknown; items?: unknown; transcript?: unknown; blocks?: unknown; placements?: unknown };
  } | null;
  const who: Respondent =
    as === 'student'
      ? studentRespondent(
          request,
          body as Record<string, unknown> | null,
          reveal ? STUDENT_REVEAL_FIELDS : STUDENT_ATTEMPT_FIELDS,
        )
      : { kind: 'visitor', deviceId: undefined };
  const key = typeof body?.activityKey === 'string' ? answerKey.get(body.activityKey) : undefined;
  if (!body || typeof body.activityKey !== 'string') throw new MockProblem(400, 'VALIDATION_FAILED');
  if (who.kind === 'visitor') who.deviceId = deviceIdOf(body.deviceId);
  const spoken = speechKey.get(body.activityKey);
  if (spoken) return gradeSpeech(body, who, spoken, reveal, who.kind === 'student' ? mockStudentOf(request) : null);
  const blanks = gapsKey.get(body.activityKey);
  if (blanks)
    return gradeGaps(body, who, blanks, reveal, 'gaps', who.kind === 'student' ? mockStudentOf(request) : null);
  const helped = freeKey.get(body.activityKey);
  if (helped)
    return gradeGaps(body, who, helped, reveal, 'free', who.kind === 'student' ? mockStudentOf(request) : null);
  const pairs = matchKey.get(body.activityKey);
  if (pairs) return gradeMatch(body, who, pairs, reveal);
  const sentence = buildKey.get(body.activityKey);
  if (sentence) return gradeBuild(body, who, sentence, reveal);
  const compared = vennKey.get(body.activityKey);
  if (compared) return gradeVenn(body, who, compared, reveal, who.kind === 'student' ? mockStudentOf(request) : null);
  if (!key) throw new MockProblem(404, 'NOT_FOUND');
  const answers = body.answer?.items;
  if (body.type !== 'choice' || body.answer?.type !== 'choice' || !Array.isArray(answers)) {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  const chosen = new Map<string, string>();
  for (const item of answers as { itemKey?: unknown; optionKey?: unknown }[]) {
    if (typeof item?.itemKey !== 'string' || typeof item.optionKey !== 'string') {
      throw new MockProblem(400, 'INVALID_ANSWER');
    }
    if (!key.items.has(item.itemKey) || chosen.has(item.itemKey)) throw new MockProblem(400, 'INVALID_ANSWER');
    chosen.set(item.itemKey, item.optionKey);
  }
  if (chosen.size !== key.items.size) throw new MockProblem(400, 'INVALID_ANSWER');

  const items = [...key.items].map(([itemKey, { correct, justification }]) => ({
    itemKey,
    correct: chosen.get(itemKey) === correct,
    justification,
  }));
  const expected = {
    type: 'choice' as const,
    items: [...key.items].map(([itemKey, { correct }]) => ({ itemKey, optionKey: correct })),
  };
  return gradedResult(body, who, reveal, key.xp, items, expected);
}

/** O Resultado de uma correção por itens (Escolha, Associar e Lacunas), com as regras de recibo e reveal da API. */
function gradedResult(
  body: { attemptId?: unknown; activityKey?: unknown },
  who: Respondent,
  reveal: boolean,
  xp: number,
  items: { itemKey: string; correct: boolean; justification?: ContentText }[],
  expected: AttemptResult['expected'],
): { data: AttemptResult } {
  const activityKey = body.activityKey as string;
  const total = items.length;
  const right = items.filter((item) => item.correct).length;
  const resultPct = right === total ? 100 : Math.min(99, Math.round((100 * right) / total));
  const open = reveal || resultPct === 100;
  // O reveal exige uma Tentativa de quem responde na Atividade e não gera recibo nem XP.
  if (reveal && !hasRecord(who, activityKey)) throw new MockProblem(409, 'ATTEMPT_REQUIRED');
  const { receipt, xpAwarded, newBadges } = reveal
    ? { receipt: undefined, xpAwarded: 0, newBadges: undefined }
    : settle(who, activityKey, body.attemptId, 'GRADED', resultPct, Math.round((xp * resultPct) / 100));
  return {
    data: {
      ...(receipt ? { receipt } : {}),
      ...(newBadges ? { newBadges } : {}),
      outcome: 'GRADED',
      resultPct,
      xpAwarded,
      items: items.map(({ justification, ...item }) =>
        open && justification !== undefined ? { ...item, justification } : item,
      ),
      ...(open ? { expected } : {}),
    },
  };
}

/**
 * O Associar no corretor do mock, como o `Grader.match` da API: cada fala ligada
 * a uma resposta da Atividade, sem repetir fala nem resposta, e todas as falas
 * cobertas; fora disso, `400 INVALID_ANSWER`. O `expected` são os pares certos,
 * na ordem das falas.
 */
function gradeMatch(
  body: { attemptId?: unknown; activityKey?: unknown; type?: unknown; answer?: { type?: unknown; items?: unknown } },
  who: Respondent,
  key: { xp: number; responses: Set<string>; items: Map<string, { correct: string; justification?: ContentText }> },
  reveal: boolean,
): { data: AttemptResult } {
  const answers = body.answer?.items;
  if (body.type !== 'match' || body.answer?.type !== 'match' || !Array.isArray(answers)) {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  const chosen = new Map<string, string>();
  const used = new Set<string>();
  for (const item of answers as { itemKey?: unknown; responseKey?: unknown }[]) {
    if (typeof item?.itemKey !== 'string' || typeof item.responseKey !== 'string') {
      throw new MockProblem(400, 'INVALID_ANSWER');
    }
    if (!key.items.has(item.itemKey) || chosen.has(item.itemKey)) throw new MockProblem(400, 'INVALID_ANSWER');
    if (!key.responses.has(item.responseKey) || used.has(item.responseKey)) {
      throw new MockProblem(400, 'INVALID_ANSWER');
    }
    chosen.set(item.itemKey, item.responseKey);
    used.add(item.responseKey);
  }
  if (chosen.size !== key.items.size) throw new MockProblem(400, 'INVALID_ANSWER');
  const items = [...key.items].map(([itemKey, { correct, justification }]) => ({
    itemKey,
    correct: chosen.get(itemKey) === correct,
    ...(justification === undefined ? {} : { justification }),
  }));
  const expected = {
    type: 'match' as const,
    items: [...key.items].map(([itemKey, { correct }]) => ({ itemKey, responseKey: correct })),
  };
  return gradedResult(body, who, reveal, key.xp, items, expected);
}

/**
 * As Lacunas (e o Extra Help da Resposta Livre, `type` `free`) no corretor do
 * mock, como o `Grader.gaps` da API: um valor por
 * lacuna, sem repetir nem faltar, de 1 a 100 caracteres e não em branco; fora
 * disso, `400 INVALID_ANSWER`. Certo quando o valor tem as mesmas palavras de
 * uma resposta aceita. O `expected` é a primeira resposta aceita de cada item.
 *
 * Com `personalized` (3.7), como o `Grader.gapItems`: as aceitas são as
 * entradas que se aplicam ao Aluno (a regra da Fala, `personalizedApplies`),
 * renderizadas com as Variáveis do Aluno, e a reserva (`accepted`) não vale;
 * sem nenhuma aplicável, a reserva. O `expected` é a primeira aplicável, crua
 * na variante do pronome, ou a primeira aceita.
 */
function gradeGaps(
  body: { attemptId?: unknown; activityKey?: unknown; type?: unknown; answer?: { type?: unknown; items?: unknown } },
  who: Respondent,
  key: { xp: number; items: MockGap[] },
  reveal: boolean,
  type: 'gaps' | 'free' = 'gaps',
  student: MockStudent | null = null,
): { data: AttemptResult } {
  const answers = body.answer?.items;
  if (body.type !== type || body.answer?.type !== type || !Array.isArray(answers)) {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  const known = new Set(key.items.map((item) => item.itemKey));
  const given = new Map<string, string>();
  for (const item of answers as { itemKey?: unknown; value?: unknown }[]) {
    if (typeof item?.itemKey !== 'string' || typeof item.value !== 'string')
      throw new MockProblem(400, 'INVALID_ANSWER');
    if (!known.has(item.itemKey) || given.has(item.itemKey)) throw new MockProblem(400, 'INVALID_ANSWER');
    if (!item.value.trim() || [...item.value].length > 100) throw new MockProblem(400, 'INVALID_ANSWER');
    given.set(item.itemKey, item.value);
  }
  if (given.size !== key.items.length) throw new MockProblem(400, 'INVALID_ANSWER');
  const vars = studentVars(student);
  const pronoun = student ? pronounOf(student) : null;
  const applicable = (gap: MockGap) =>
    (gap.personalized ?? []).filter((entry) => personalizedApplies(entry.accepted, entry.whenLikes, vars, pronoun));
  const formsOf = (gap: MockGap) => {
    const chosen = applicable(gap);
    if (chosen.length === 0) return gap.accepted;
    return chosen.flatMap((entry) => variantsOf(entry.accepted)).map((form) => renderPlain(form, vars));
  };
  const items = key.items.map((gap) => {
    const value = gapWords(given.get(gap.itemKey)!).join(' ');
    return {
      itemKey: gap.itemKey,
      correct: value !== '' && formsOf(gap).some((form) => gapWords(form).join(' ') === value),
      ...(gap.justification === undefined ? {} : { justification: gap.justification }),
    };
  });
  // No Extra Help, o reveal exige uma Tentativa corrigida: a conclusão `VIEWED` não basta (como na API).
  if (reveal && type === 'free' && !hasRecord(who, body.activityKey as string, true)) {
    throw new MockProblem(409, 'ATTEMPT_REQUIRED');
  }
  const values = key.items.map((gap) => {
    const first = applicable(gap)[0];
    return { itemKey: gap.itemKey, value: first ? chooseVariant(first.accepted, pronoun) : gap.accepted[0]! };
  });
  const expected =
    type === 'free' ? { type: 'free' as const, items: values } : { type: 'gaps' as const, items: values };
  const graded = gradedResult(body, who, reveal, key.xp, items, expected);
  // O Extra Help da Resposta Livre leva a marca no Resultado, como na API.
  return type === 'free' ? { data: { ...graded.data, extraHelp: true } } : graded;
}

/**
 * O Build a Sentence no corretor do mock, como o `Grader.build` da API: os
 * `blockKey` da frase, ao menos um, sem repetir nem bloco desconhecido; fora
 * disso, `400 INVALID_ANSWER`. Um Item (a `activityKey`), certo quando o texto
 * dos blocos juntos por espaço tem as palavras de uma forma aceita. O
 * `expected` é uma montagem da primeira forma aceita.
 */
function gradeBuild(
  body: { attemptId?: unknown; activityKey?: unknown; type?: unknown; answer?: { type?: unknown; blocks?: unknown } },
  who: Respondent,
  key: { xp: number; blocks: Map<string, string>; accepted: string[]; justification?: ContentText },
  reveal: boolean,
): { data: AttemptResult } {
  const given = body.answer?.blocks;
  if (body.type !== 'build' || body.answer?.type !== 'build' || !Array.isArray(given) || given.length === 0) {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  const seen = new Set<string>();
  for (const blockKey of given) {
    if (typeof blockKey !== 'string' || !key.blocks.has(blockKey) || seen.has(blockKey)) {
      throw new MockProblem(400, 'INVALID_ANSWER');
    }
    seen.add(blockKey);
  }
  const sentence = gapWords((given as string[]).map((blockKey) => key.blocks.get(blockKey)!).join(' ')).join(' ');
  const correct = sentence !== '' && key.accepted.some((form) => gapWords(form).join(' ') === sentence);
  const items = [
    {
      itemKey: body.activityKey as string,
      correct,
      ...(key.justification === undefined ? {} : { justification: key.justification }),
    },
  ];
  const expected = { type: 'build' as const, blocks: assemble(gapWords(key.accepted[0]!), key.blocks) };
  return gradedResult(body, who, reveal, key.xp, items, expected);
}

const VENN_AREAS: ReadonlySet<unknown> = new Set<VennArea>(['student', 'both', 'alex']);

/**
 * O Diagrama de Venn no corretor do mock, como o `Grader.venn` da API: cada
 * item posto uma vez, com chave conhecida e área do `enum`; fora disso, `400
 * INVALID_ANSWER` (lista vazia vale: todos fora). A área certa: os dois gostam,
 * `both`; só o Aluno, `student`; só Alex, `alex`; nenhum, fora. O Aluno gosta
 * quando `likes.<swipeItemKey>` é `like` (o Visitante não tem gostos). Um Item
 * por item, na ordem do conteúdo; o `expected` omite os itens fora.
 */
function gradeVenn(
  body: {
    attemptId?: unknown;
    activityKey?: unknown;
    type?: unknown;
    answer?: { type?: unknown; placements?: unknown };
  },
  who: Respondent,
  key: { xp: number; items: Map<string, { swipeItemKey: string; alexLikes: boolean; justification?: ContentText }> },
  reveal: boolean,
  student: MockStudent | null,
): { data: AttemptResult } {
  const given = body.answer?.placements;
  if (body.type !== 'venn' || body.answer?.type !== 'venn' || !Array.isArray(given)) {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  const chosen = new Map<string, VennArea>();
  for (const placement of given as { itemKey?: unknown; area?: unknown }[]) {
    const itemKey = placement?.itemKey;
    if (typeof itemKey !== 'string' || !key.items.has(itemKey) || chosen.has(itemKey)) {
      throw new MockProblem(400, 'INVALID_ANSWER');
    }
    if (!VENN_AREAS.has(placement.area)) throw new MockProblem(400, 'INVALID_ANSWER');
    chosen.set(itemKey, placement.area as VennArea);
  }
  const vars = studentVars(student);
  const right = new Map<string, VennArea | undefined>();
  for (const [itemKey, { swipeItemKey, alexLikes }] of key.items) {
    const studentLikes = vars[`likes.${swipeItemKey}`] === 'like';
    right.set(itemKey, studentLikes && alexLikes ? 'both' : studentLikes ? 'student' : alexLikes ? 'alex' : undefined);
  }
  const items = [...key.items].map(([itemKey, { justification }]) => ({
    itemKey,
    correct: chosen.get(itemKey) === right.get(itemKey),
    ...(justification === undefined ? {} : { justification }),
  }));
  const expected = {
    type: 'venn' as const,
    placements: [...right].flatMap(([itemKey, area]) => (area ? [{ itemKey, area }] : [])),
  };
  return gradedResult(body, who, reveal, key.xp, items, expected);
}

/** Uma montagem das palavras com blocos distintos (busca em profundidade); sem montagem, lista vazia. */
function assemble(target: string[], blocks: Map<string, string>): string[] {
  const words = [...blocks].map(([blockKey, text]) => [blockKey, gapWords(text)] as const);
  const walk = (position: number, path: string[]): string[] | null => {
    if (position === target.length) return path;
    for (const [blockKey, own] of words) {
      if (path.includes(blockKey) || own.length === 0) continue;
      if (own.every((word, i) => target[position + i] === word)) {
        const found = walk(position + own.length, [...path, blockKey]);
        if (found) return found;
      }
    }
    return null;
  };
  return target.length > 0 ? (walk(0, []) ?? []) : [];
}

/** As variantes de um texto do conteúdo: a string, ou as três de pronome. */
function variantsOf(text: ContentText): string[] {
  return typeof text === 'string' ? [text] : [text.he, text.she, text.they];
}

/**
 * As Variáveis do corretor da Fala (3.6) e das Lacunas (3.7), como o
 * `StudentIdentity.variables` da API: o avatar e os gostos do perfil do Aluno. Nome e país ficam fora (o App
 * os manda como token); o Visitante não tem nenhuma.
 */
function studentVars(student: MockStudent | null): Record<string, string> {
  const vars: Record<string, string> = {};
  if (!student) return vars;
  for (const field of AVATAR_FIELDS) {
    const value = student.avatar?.[field];
    if (value) vars[`avatar.${field}`] = value;
  }
  for (const [item, preference] of Object.entries(student.likes ?? {})) vars[`likes.${item}`] = preference;
  return vars;
}

/**
 * A Fala no corretor do mock, como o `Grader.speech` da API: tudo ou nada, um
 * item (a `activityKey`), transcrição em branco ou acima de 500 caracteres é
 * `400 INVALID_ANSWER`. As formas (alvo, alternativas e personalizadas, em
 * todas as variantes) saem renderizadas com as Variáveis do corretor; o
 * `expected` é a frase escolhida (3.6), crua, e vem sempre (o da API também).
 */
function gradeSpeech(
  body: {
    attemptId?: unknown;
    activityKey?: unknown;
    type?: unknown;
    answer?: { type?: unknown; transcript?: unknown };
  },
  who: Respondent,
  key: SpeechKey,
  reveal: boolean,
  student: MockStudent | null,
): { data: AttemptResult } {
  const activityKey = body.activityKey as string;
  const transcript = body.answer?.transcript;
  if (body.type !== 'speech' || body.answer?.type !== 'speech' || typeof transcript !== 'string') {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  if (!transcript.trim() || [...transcript].length > 500) throw new MockProblem(400, 'INVALID_ANSWER');
  if (reveal && !hasRecord(who, activityKey)) throw new MockProblem(409, 'ATTEMPT_REQUIRED');
  const vars = studentVars(student);
  const forms = key.forms.flatMap(variantsOf).map((form) => renderPlain(form, vars));
  const right = speechMatches(transcript, forms);
  const pronoun = student ? pronounOf(student) : null;
  const chosen = chooseVariant(chooseSpeechTarget(key, vars, pronoun).text, pronoun);
  const resultPct = right ? 100 : 0;
  const { receipt, xpAwarded, newBadges } = reveal
    ? { receipt: undefined, xpAwarded: 0, newBadges: undefined }
    : settle(who, activityKey, body.attemptId, 'GRADED', resultPct, right ? key.xp : 0);
  return {
    data: {
      ...(receipt ? { receipt } : {}),
      ...(newBadges ? { newBadges } : {}),
      outcome: 'GRADED',
      resultPct,
      xpAwarded,
      items: [{ itemKey: activityKey, correct: right }],
      expected: { type: 'speech', transcript: chosen },
    },
  };
}

/**
 * Conclusão sem correção (VIEWED ou SKIPPED), sem XP; o `deviceId` é obrigatório.
 * O Tipo decide a conclusão aceita; fora dela, `409 COMPLETION_NOT_ALLOWED`.
 */
async function complete(request: Request, as: 'visitor' | 'student' = 'visitor'): Promise<{ data: CompletionResult }> {
  const body = (await request.json().catch(() => null)) as {
    attemptId?: unknown;
    deviceId?: unknown;
    activityKey?: unknown;
    outcome?: unknown;
  } | null;
  const who: Respondent =
    as === 'student'
      ? studentRespondent(request, body as Record<string, unknown> | null, STUDENT_COMPLETION_FIELDS)
      : { kind: 'visitor', deviceId: undefined };
  if (!body || typeof body.activityKey !== 'string' || typeof body.attemptId !== 'string') {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (who.kind === 'visitor') {
    who.deviceId = deviceIdOf(body.deviceId);
    if (!who.deviceId) throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (body.outcome !== 'VIEWED' && body.outcome !== 'SKIPPED') throw new MockProblem(400, 'VALIDATION_FAILED');
  const activityKey = body.activityKey;
  const activity = findMockActivity(activityKey);
  if (!activity) throw new MockProblem(404, 'NOT_FOUND');
  if (ALLOWED_COMPLETION[activity.type] !== body.outcome) throw new MockProblem(409, 'COMPLETION_NOT_ALLOWED');
  const { receipt, newBadges } = settle(who, activityKey, body.attemptId, body.outcome, undefined, 0);
  // A Resposta Livre: a resposta-modelo vem na conclusão, também na repetição.
  const model = freeKey.get(activityKey)?.modelAnswer;
  return {
    data: {
      outcome: body.outcome,
      xpAwarded: 0,
      ...(receipt ? { receipt } : {}),
      ...(newBadges ? { newBadges } : {}),
      ...(model === undefined ? {} : { modelAnswer: model }),
    },
  };
}

/** A frase do resumo do Estágio 1 (1.20), com o nome do Visitante [ASSUMPTION: texto do mock, não do conteúdo]. */
const STAGE_COMPLETION = 'Now you can say hello and tell people where you are from, {name}.';

const EVENT_FIELDS = new Set(['type', 'deviceId', 'versionId', 'activityKey']);

/**
 * Evento do Visitante (1.20), como a rota da API: corpo fechado (campo
 * desconhecido é `400`), `deviceId` UUID obrigatório e, no `ACTIVITY_STARTED`,
 * `versionId` e `activityKey` de uma Atividade do Estágio (senão, `404`).
 * Responde 202 sem corpo.
 */
async function recordEvent(request: Request): Promise<undefined> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !EVENT_FIELDS.has(key))) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (!deviceIdOf(body.deviceId)) throw new MockProblem(400, 'VALIDATION_FAILED');
  if (body.type === 'VISITOR_SESSION_STARTED') {
    if (body.versionId !== undefined || body.activityKey !== undefined) throw new MockProblem(400, 'VALIDATION_FAILED');
    return undefined;
  }
  if (body.type !== 'ACTIVITY_STARTED') throw new MockProblem(400, 'VALIDATION_FAILED');
  if (typeof body.versionId !== 'string' || typeof body.activityKey !== 'string') {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (body.versionId !== VERSION_ID || !knownActivity(body.activityKey)) throw new MockProblem(404, 'NOT_FOUND');
  return undefined;
}

/** Atividade de algum Estágio do mock: o 1 ou o das variantes da Escolha (3.1). */
function findMockActivity(activityKey: unknown): ActivityView | undefined {
  return [...stage1Activities, ...choiceVariantActivities].find((activity) => activity.activityKey === activityKey);
}
const knownActivity = (activityKey: unknown) => findMockActivity(activityKey) !== undefined;

const STUDENT_EVENT_FIELDS = new Set(['type', 'versionId', 'activityKey']);

/**
 * Evento do Aluno (2.4), como a rota da API: sessão (senão 401), corpo fechado
 * (o `deviceId` é campo desconhecido, 400), só `ACTIVITY_STARTED`, de uma
 * Atividade do Estágio (senão 404). Responde 202 sem corpo.
 */
async function recordStudentEvent(request: Request): Promise<undefined> {
  mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !STUDENT_EVENT_FIELDS.has(key))) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (body.type !== 'ACTIVITY_STARTED' || typeof body.versionId !== 'string' || typeof body.activityKey !== 'string') {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (body.versionId !== VERSION_ID || !knownActivity(body.activityKey)) throw new MockProblem(404, 'NOT_FOUND');
  return undefined;
}

/** O Progresso do Aluno da sessão do mock: o XP somado a cada leitura e a primeira conclusão de cada Atividade. */
function studentProgress(request: Request) {
  const { email } = mockStudentOf(request);
  const results = [...studentRecords.entries()]
    .filter(([key]) => key.startsWith(`${email}|`))
    .map(([, record]) => ({
      unitKey: unit1.unitKey,
      activityKey: record.activityKey,
      outcome: record.outcome,
      ...(record.resultPct === undefined ? {} : { resultPct: record.resultPct }),
      xpAwarded: record.xpAwarded,
      studyTimeMs: record.studyTimeMs,
    }));
  return { data: { xpTotal: results.reduce((sum, result) => sum + result.xpAwarded, 0), results } };
}

/**
 * O resumo do Estágio do Aluno (2.7), com o cálculo da API: só as Atividades do
 * Estágio na versão do mock (a removida não conta), XP somado, média
 * arredondada só dos `GRADED` (ausente sem nenhum), puladas e tempo somado.
 * Estágio sem todas registradas: `409 STAGE_NOT_COMPLETED`; Unidade ou Estágio
 * desconhecido: `404`.
 */
function studentStageSummary(request: Request) {
  const { email } = mockStudentOf(request);
  const match = /\/units\/([^/]+)\/stages\/([^/]+)\/summary/.exec(new URL(request.url).pathname);
  const unitKey = match ? decodeURIComponent(match[1]!) : '';
  const stageKey = match ? decodeURIComponent(match[2]!) : '';
  const activities =
    stageKey === 'stage-1' ? stage1Activities : stageKey === CHOICE_VARIANTS_STAGE_KEY ? choiceVariantActivities : null;
  if (unitKey !== unit1.unitKey || !activities) throw new MockProblem(404, 'NOT_FOUND');
  const keys = new Set(activities.map((activity) => activity.activityKey));
  const records = [...studentRecords.entries()]
    .filter(([key]) => key.startsWith(`${email}|`))
    .map(([, record]) => record)
    .filter((record) => keys.has(record.activityKey));
  if (new Set(records.map((record) => record.activityKey)).size < keys.size) {
    throw new MockProblem(409, 'STAGE_NOT_COMPLETED');
  }
  const graded = records.flatMap((record) =>
    record.outcome === 'GRADED' && record.resultPct !== undefined ? [record.resultPct] : [],
  );
  return {
    data: {
      unitKey,
      stageKey,
      xpAwarded: records.reduce((sum, record) => sum + record.xpAwarded, 0),
      ...(graded.length
        ? { averageResultPct: Math.round(graded.reduce((sum, pct) => sum + pct, 0) / graded.length) }
        : {}),
      skippedCount: records.filter((record) => record.outcome === 'SKIPPED').length,
      studyTimeMs: records.reduce((sum, record) => sum + (record.studyTimeMs ?? 0), 0),
    },
  };
}

/** O título do Estágio 1 do mock, o mesmo da Unidade e do Estágio. */
const STAGE_1_TITLE = 'Meet & Greet';

/** Os Estágios da `unit-1` do mock, na ordem de `GET /units/unit-1`: o painel e a conclusão da Unidade (3.9) os percorrem. */
function mockUnitStages(): { stageKey: string; title: string; activities: ActivityView[] }[] {
  return [
    { stageKey: 'stage-1', title: STAGE_1_TITLE, activities: stage1Activities },
    { stageKey: CHOICE_VARIANTS_STAGE_KEY, title: CHOICE_VARIANTS_TITLE, activities: choiceVariantActivities },
  ];
}

/** O Badge `UNIT_COMPLETED` do catálogo da `unit-1` (3.9), como o `unit.json` da API. */
export const MOCK_UNIT_BADGE = {
  badgeKey: 'campus-explorer',
  unitKey: 'unit-1',
  name: 'Campus Explorer',
  mediaKey: 'badge-campus-explorer',
  criteria: 'Finish every stage of Unit 1.',
  media: {},
} as const;

/** O Badge `STAGE_COMPLETED{stage-1}` do catálogo proposto da Unit 1 (3.15). */
export const MOCK_STAGE_BADGE = {
  badgeKey: 'meet-and-greet',
  unitKey: 'unit-1',
  name: 'Meet & Greet',
  mediaKey: 'badge-meet-and-greet',
  criteria: 'Finish stage 1.',
  media: {},
} as const;

/** O Badge `SPEECH_ANSWERED_COUNT{1}` do catálogo proposto (3.15). */
export const MOCK_SPEECH_BADGE = {
  badgeKey: 'first-words',
  unitKey: 'unit-1',
  name: 'First Words',
  mediaKey: 'badge-first-words',
  criteria: 'Answer your first speaking activity.',
  media: {},
} as const;

/**
 * O Badge `FIRST_TRY_CORRECT_COUNT` do catálogo proposto (3.15), com `n` 1 no
 * mock (o proposto é 10): assim o aviso do meio do Estágio aparece no primeiro Acerto.
 */
export const MOCK_CORRECT_BADGE = {
  badgeKey: 'sharp-mind',
  unitKey: 'unit-1',
  name: 'Sharp Mind',
  mediaKey: 'badge-sharp-mind',
  criteria: 'Get an activity right on the first try.',
  media: {},
} as const;

type MockBadgeRule =
  | { type: 'UNIT_COMPLETED' }
  | { type: 'STAGE_COMPLETED'; stageKey: string }
  | { type: 'SPEECH_ANSWERED_COUNT'; n: number }
  | { type: 'FIRST_TRY_CORRECT_COUNT'; n: number };

/** O catálogo `badges[]` da `unit-1` do mock (3.15, 3.16), na ordem do `unit.json`. */
export const MOCK_BADGE_CATALOG: readonly { badge: NewBadge; rule: MockBadgeRule }[] = [
  { badge: MOCK_UNIT_BADGE, rule: { type: 'UNIT_COMPLETED' } },
  { badge: MOCK_STAGE_BADGE, rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-1' } },
  { badge: MOCK_SPEECH_BADGE, rule: { type: 'SPEECH_ANSWERED_COUNT', n: 1 } },
  { badge: MOCK_CORRECT_BADGE, rule: { type: 'FIRST_TRY_CORRECT_COUNT', n: 1 } },
];

/** O Badge sem o `media` do `NewBadge` (8.6): como o perfil e o catálogo o guardam. */
function badgeEntry({ media: _media, ...badge }: NewBadge) {
  return badge;
}

/** Uma primeira resposta, para as regras: a Atividade, o `outcome` e o Resultado. */
type MockFirst = { activityKey: string; outcome: string; resultPct?: number };

/** As primeiras de quem responde: as do aparelho (Visitante) ou as da conta (Aluno). */
function firstsOf(who: Respondent): MockFirst[] {
  if (who.kind === 'student') return recordsOf(who.email);
  if (!who.deviceId) return [];
  const prefix = `${who.deviceId}|`;
  return [...firstRecords.entries()]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, record]) => ({
      activityKey: key.slice(prefix.length),
      outcome: record.outcome,
      resultPct: record.resultPct,
    }));
}

/** A regra (fora a de Unidade) cumprida pelas primeiras, como o `BadgeRules` da API. */
function mockRuleMet(rule: MockBadgeRule, firsts: readonly MockFirst[]): boolean {
  switch (rule.type) {
    case 'STAGE_COMPLETED': {
      const stage = mockUnitStages().find((entry) => entry.stageKey === rule.stageKey);
      return !!stage && stageCovered(stage.activities, new Set(firsts.map((first) => first.activityKey)));
    }
    case 'SPEECH_ANSWERED_COUNT':
      return (
        firsts.filter((first) => first.outcome === 'GRADED' && findMockActivity(first.activityKey)?.type === 'speech')
          .length >= rule.n
      );
    case 'FIRST_TRY_CORRECT_COUNT':
      return firsts.filter((first) => first.outcome === 'GRADED' && first.resultPct === 100).length >= rule.n;
    default:
      return false;
  }
}

/**
 * Os Badges que a primeira gravação de `activityKey` deu, na ordem do catálogo
 * (3.15, 3.16). O Aluno: cada regra cumprida e ainda não ganha é gravada, e o
 * de Unidade sai quando esta gravação concluiu a Unidade. O Visitante: as
 * regras cumpridas depois desta gravação e não antes, nunca a de Unidade, sem
 * gravar nada (a migração concede na conta). O mock só concede na gravação,
 * não na leitura do painel.
 */
function mockNewBadges(who: Respondent, activityKey: string): NewBadge[] {
  if (!hasRecord(who, activityKey)) return [];
  const firsts = firstsOf(who);
  if (who.kind === 'visitor') {
    const before = firsts.filter((first) => first.activityKey !== activityKey);
    return MOCK_BADGE_CATALOG.filter(
      ({ rule }) => rule.type !== 'UNIT_COMPLETED' && mockRuleMet(rule, firsts) && !mockRuleMet(rule, before),
    ).map(({ badge }) => ({ ...badge }));
  }
  const { email } = who;
  const unitWasDone = unitCompletions.has(email);
  const unitNow = reconcileMockUnit(email) !== undefined;
  const earnedAt = new Date().toISOString();
  const granted: NewBadge[] = [];
  for (const { badge, rule } of MOCK_BADGE_CATALOG) {
    if (rule.type === 'UNIT_COMPLETED') {
      if (!unitWasDone && unitNow) granted.push({ ...badge });
      continue;
    }
    const earned = studentBadges.get(email) ?? [];
    if (earned.some((entry) => entry.badgeKey === badge.badgeKey) || !mockRuleMet(rule, firsts)) continue;
    studentBadges.set(email, [...earned, { ...badgeEntry(badge), earnedAt }]);
    granted.push({ ...badge });
  }
  return granted;
}

/** A conclusão da Unidade de cada Aluno do mock (3.9), gravada uma vez e nunca revogada: chave, o e-mail. */
type UnitCompletion = { completedAt: string; skippedCount: number };
const unitCompletions = new Map<string, UnitCompletion>();
/** Os Badges de cada Aluno do mock, na ordem da concessão. */
const studentBadges = new Map<string, components['schemas']['StudentBadge'][]>();

/** Os registros do Aluno do mock, na ordem de gravação. */
function recordsOf(email: string): StudentRecord[] {
  return [...studentRecords.entries()].filter(([key]) => key.startsWith(`${email}|`)).map(([, record]) => record);
}

/** O Estágio está coberto: toda Atividade tem registro (puladas contam), menos a nova de `addMockOptionalActivity`. */
function stageCovered(activities: readonly ActivityView[], done: ReadonlySet<string>): boolean {
  return activities.every((activity) => activity.activityKey === optionalActivityKey || done.has(activity.activityKey));
}

/**
 * Reconcilia a conclusão da Unidade, como a API (3.9): com todos os Estágios
 * cobertos, grava uma vez a conclusão (com as puladas da Unidade) e o Badge do
 * catálogo. Concluída, fica concluída, mesmo com Atividade nova (3.8).
 */
function reconcileMockUnit(email: string): UnitCompletion | undefined {
  const saved = unitCompletions.get(email);
  if (saved) return saved;
  const records = recordsOf(email);
  const done = new Set(records.map((record) => record.activityKey));
  if (!mockUnitStages().every((stage) => stageCovered(stage.activities, done))) return undefined;
  const keys = new Set(mockUnitStages().flatMap((stage) => stage.activities.map((activity) => activity.activityKey)));
  const completion = {
    completedAt: new Date().toISOString(),
    skippedCount: records.filter((record) => keys.has(record.activityKey) && record.outcome === 'SKIPPED').length,
  };
  unitCompletions.set(email, completion);
  studentBadges.set(email, [
    ...(studentBadges.get(email) ?? []),
    { ...badgeEntry(MOCK_UNIT_BADGE), earnedAt: completion.completedAt },
  ]);
  return completion;
}

/**
 * O painel do Aluno da sessão do mock (2.5), calculado dos registros a cada
 * leitura, como a API: os Estágios da `unit-1` (o 1 e o `choice-variants`)
 * concluem com todas as Atividades registradas (puladas contam); o primeiro
 * não concluído é o `CURRENT`, e os seguintes, `LOCKED`. O `next` é a primeira
 * Atividade sem registro do `CURRENT`, e a média é só dos `GRADED`. A Unidade
 * conclui (3.9) com todos os Estágios, uma vez, com o Badge; a Unit 2 é "em
 * breve", sem Estágios, travada até a Unit 1 concluir.
 */
function studentDashboard(request: Request) {
  const student = mockStudentOf(request);
  const records = recordsOf(student.email);
  const done = new Set(records.map((record) => record.activityKey));
  const completion = reconcileMockUnit(student.email);
  const unitStages = mockUnitStages();
  const current = unitStages.findIndex((stage) => !stageCovered(stage.activities, done));
  const stages = unitStages.map((stage, index) => {
    const covered = current === -1 || index < current;
    // A Atividade nova (3.8) não conta para concluir: a conclusão gravada não muda.
    const optionalIndex =
      covered && optionalActivityKey && !done.has(optionalActivityKey)
        ? stage.activities.findIndex((activity) => activity.activityKey === optionalActivityKey)
        : -1;
    return {
      stageKey: stage.stageKey,
      title: stage.title,
      state: covered ? ('COMPLETED' as const) : index === current ? ('CURRENT' as const) : ('LOCKED' as const),
      ...(optionalIndex === -1
        ? {}
        : {
            optionalNext: {
              stageKey: stage.stageKey,
              activityKey: optionalActivityKey!,
              position: optionalIndex + 1,
              total: stage.activities.length,
            },
          }),
    };
  });
  const currentStage = current === -1 ? undefined : unitStages[current]!;
  const pending = currentStage?.activities.findIndex((activity) => !done.has(activity.activityKey)) ?? -1;
  const unitKeys = new Set(unitStages.flatMap((stage) => stage.activities.map((activity) => activity.activityKey)));
  const graded = records.flatMap((record) =>
    record.outcome === 'GRADED' && record.resultPct !== undefined ? [record.resultPct] : [],
  );
  const average = graded.length ? Math.round(graded.reduce((sum, pct) => sum + pct, 0) / graded.length) : undefined;
  return {
    data: {
      ...(student.name ? { name: student.name } : {}),
      xpTotal: records.reduce((sum, record) => sum + record.xpAwarded, 0),
      badgeCount: studentBadges.get(student.email)?.length ?? 0,
      units: [
        {
          unitKey: unit1.unitKey,
          order: unit1.order,
          title: unit1.title,
          comingSoon: false,
          completed: completion !== undefined,
          locked: false,
          versionId: VERSION_ID,
          started: records.some((record) => unitKeys.has(record.activityKey)),
          stagesCompleted: stages.filter((stage) => stage.state === 'COMPLETED').length,
          stagesTotal: stages.length,
          ...(average === undefined ? {} : { averageResultPct: average }),
          stages,
          ...(currentStage && pending !== -1
            ? {
                next: {
                  stageKey: currentStage.stageKey,
                  activityKey: currentStage.activities[pending]!.activityKey,
                  position: pending + 1,
                  total: currentStage.activities.length,
                },
              }
            : {}),
        },
        {
          unitKey: unit2.unitKey,
          order: unit2.order,
          title: unit2.title,
          comingSoon: true,
          completed: false,
          locked: completion === undefined,
          versionId: unit2.versionId,
          started: false,
          stagesCompleted: 0,
          stagesTotal: 0,
          stages: [],
        },
      ],
    },
  };
}

/**
 * O resumo da Unidade do Aluno (3.9), com o cálculo da API: reconcilia como o
 * painel; XP, média dos `GRADED` (ausente sem nenhum) e tempo somados das
 * Atividades da Unidade; as puladas da conclusão e o Badge. Unidade não
 * concluída (a Unit 2 "em breve" nunca conclui): `409 UNIT_NOT_COMPLETED`;
 * Unidade desconhecida: `404`.
 */
function studentUnitSummary(request: Request) {
  const { email } = mockStudentOf(request);
  const match = /\/units\/([^/]+)\/summary/.exec(new URL(request.url).pathname);
  const unitKey = match ? decodeURIComponent(match[1]!) : '';
  if (unitKey === unit2.unitKey) throw new MockProblem(409, 'UNIT_NOT_COMPLETED');
  if (unitKey !== unit1.unitKey) throw new MockProblem(404, 'NOT_FOUND');
  const completion = reconcileMockUnit(email);
  if (!completion) throw new MockProblem(409, 'UNIT_NOT_COMPLETED');
  const keys = new Set(mockUnitStages().flatMap((stage) => stage.activities.map((activity) => activity.activityKey)));
  const records = recordsOf(email).filter((record) => keys.has(record.activityKey));
  const graded = records.flatMap((record) =>
    record.outcome === 'GRADED' && record.resultPct !== undefined ? [record.resultPct] : [],
  );
  const badge = studentBadges.get(email)?.find((entry) => entry.unitKey === unitKey);
  return {
    data: {
      unitKey,
      versionId: VERSION_ID,
      completedAt: completion.completedAt,
      xpAwarded: records.reduce((sum, record) => sum + record.xpAwarded, 0),
      ...(graded.length
        ? { averageResultPct: Math.round(graded.reduce((sum, pct) => sum + pct, 0) / graded.length) }
        : {}),
      skippedCount: completion.skippedCount,
      studyTimeMs: records.reduce((sum, record) => sum + (record.studyTimeMs ?? 0), 0),
      ...(badge ? { badge } : {}),
      media: {},
    },
  };
}

/** As respostas da pesquisa (3.10) de cada Aluno do mock: só a hora; o comentário não é guardado. */
const surveyResponses = new Map<string, string>();

/** `GET /students/me/survey` (3.10): respondida ou não. */
function mockSurveyStatus(request: Request) {
  const { email } = mockStudentOf(request);
  const answeredAt = surveyResponses.get(email);
  return { data: answeredAt ? { answered: true, answeredAt } : { answered: false } };
}

const SURVEY_FIELDS = ['confidence', 'overall', 'comment'];
const surveyScore = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;

/**
 * `POST /students/me/survey` (3.10): 201 com `{answered: true, answeredAt}`,
 * como a API: corpo fechado, notas inteiras de 1 a 5, comentário opcional de
 * até 1000 caracteres (400 `VALIDATION_FAILED`); a segunda resposta dá 409
 * `SURVEY_ALREADY_ANSWERED`.
 */
async function mockAnswerSurvey(request: Request) {
  const { email } = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => !SURVEY_FIELDS.includes(key)) ||
    !surveyScore(body.confidence) ||
    !surveyScore(body.overall) ||
    (body.comment != null && (typeof body.comment !== 'string' || body.comment.trim().length > 1000))
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (surveyResponses.has(email)) throw new MockProblem(409, 'SURVEY_ALREADY_ANSWERED');
  const answeredAt = new Date().toISOString();
  surveyResponses.set(email, answeredAt);
  return { data: { answered: true, answeredAt } };
}

/**
 * Os Badges do Aluno da sessão do mock (3.9), na ordem da concessão; sem Badge,
 * lista vazia. O `catalog` (3.15): o catálogo da `unit-1` com `earned` e
 * `earnedAt`, e no fim os ganhos que saíram dele.
 */
function studentBadgeList(request: Request) {
  const { email } = mockStudentOf(request);
  const badges = [...(studentBadges.get(email) ?? [])];
  const byKey = new Map(badges.map((badge) => [badge.badgeKey, badge]));
  const inCatalog = new Set(MOCK_BADGE_CATALOG.map(({ badge }) => badge.badgeKey));
  const catalog = [
    ...MOCK_BADGE_CATALOG.map(({ badge }) => {
      const got = byKey.get(badge.badgeKey);
      const entry = badgeEntry(badge);
      return got ? { ...entry, earned: true, earnedAt: got.earnedAt } : { ...entry, earned: false };
    }),
    ...badges.filter((badge) => !inCatalog.has(badge.badgeKey)).map((badge) => ({ ...badge, earned: true })),
  ];
  // As artes do mock vêm todas no App (`bundled`): nenhuma URL remota.
  return { data: { badges, catalog, media: {} } };
}

/** As rotas que só respondem `201 Created` no contrato (sem 200), por `MÉTODO caminho`. */
export const MOCK_CREATED: ReadonlySet<string> = new Set([
  'POST /api/v1/auth/signup',
  'POST /api/v1/students/me/survey',
  'POST /api/v1/team/accounts',
  'POST /api/v1/admin/content/drafts',
  'POST /api/v1/admin/content/drafts/{unitKey}/stages',
  'POST /api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activities',
  'POST /api/v1/admin/content/drafts/{unitKey}/media',
]);

/** As rotas que respondem `204 No Content` no contrato (as outras sem corpo dão 202), por `MÉTODO caminho`. */
export const MOCK_NO_CONTENT: ReadonlySet<string> = new Set([
  'POST /api/v1/auth/logout',
  'POST /api/v1/auth/password-reset',
  'POST /api/v1/auth/password-setup',
  'POST /api/v1/students/me/password',
  'POST /api/v1/account/email-change/confirm',
  'PUT /api/v1/students/me/dialogue-answers',
  'PUT /api/v1/students/me/avatar-choices',
  'PUT /api/v1/students/me/swipe-choices',
  'POST /api/v1/students/me/deletion',
  'POST /api/v1/team/accounts/{id}/deactivate',
  'POST /api/v1/team/accounts/{id}/reactivate',
  'PUT /api/v1/team/accounts/{id}/content-approver',
  'POST /api/v1/admin/content/drafts/{unitKey}/versions/{versionId}/publish',
  'POST /api/v1/admin/content/units/{unitKey}/versions/import',
]);

type MockStudent = components['schemas']['StudentProfile'];
type MockStaff = components['schemas']['StaffProfile'];

/** A senha falsa das contas da equipe do mock (4.2): só deste mock, para abrir o Painel à mão. */
export const MOCK_STAFF_PASSWORD = 'painel1234';

/** Uma conta da equipe do mock; sem senha (`null`), a conta ainda é um convite (4.3). */
type MockStaffAccount = { id: string; password: string | null; staff: MockStaff; deactivated: boolean };
type MockTeamAccount = components['schemas']['TeamAccount'];

function initialStaffAccounts(): [string, MockStaffAccount][] {
  return [
    [
      'admin@fluveny.local',
      {
        id: '656e000000000000000000a1',
        password: MOCK_STAFF_PASSWORD,
        // Como o perfil `local` da API: o Administrador nasce Aprovador de conteúdo (8.9), o Criador não.
        staff: { name: 'Coordenação', email: 'admin@fluveny.local', role: 'ADMIN', contentApprover: true },
        deactivated: false,
      },
    ],
    [
      'criador@fluveny.local',
      {
        id: '656e000000000000000000b1',
        password: MOCK_STAFF_PASSWORD,
        staff: { name: 'Letras', email: 'criador@fluveny.local', role: 'CONTENT_CREATOR', contentApprover: false },
        deactivated: false,
      },
    ],
  ];
}

/** As contas da equipe do mock, por e-mail em minúsculas. */
const mockStaffAccounts = new Map<string, MockStaffAccount>(initialStaffAccounts());
let staffAccountSeq = 0;
/** A sessão da equipe do mock: a conta e, no Android, o token esperado no Bearer. */
let mockStaffSession: { email: string; token: string | null; revoked?: boolean } | null = null;

/** Uma conta do mock: a senha (só na memória do mock), o perfil e se está desativada. */
type MockAccount = { password: string; student: MockStudent; deactivated: boolean };
/** As contas do mock, por e-mail em minúsculas. */
const mockAccounts = new Map<string, MockAccount>();
/** A sessão do mock: o Aluno e, no Android, o token esperado no Bearer. */
let mockSession: { student: MockStudent; token: string | null } | null = null;
/** Os e-mails confirmados no mock. */
const confirmedEmails = new Set<string>();
/** Os tokens de confirmação válidos, com o e-mail de cada um (um por conta: o reenvio troca). */
const confirmationTokens = new Map<string, string>();
let lastConfirmationToken: string | null = null;
let confirmationSeq = 0;
/** Resposta forçada do reenvio (testes e mock manual): `409` ou `429`. */
let forcedResend: 'EMAIL_ALREADY_CONFIRMED' | 'TOO_MANY_REQUESTS' | null = null;
/** Resposta forçada do login (testes e mock manual): `429`. */
let forcedLogin: 'LOGIN_THROTTLED' | null = null;
/** Os e-mails cujo prazo de 7 dias para confirmar já passou (o mock não conta o tempo). */
const overdueEmails = new Set<string>();
/** Os tokens de redefinição válidos, com o e-mail de cada um (vários por conta: um pedido novo não invalida os outros). */
const passwordResetTokens = new Map<string, string>();
let lastPasswordResetToken: string | null = null;
let passwordResetSeq = 0;
/** Resposta forçada do pedido de recuperação (testes e mock manual): `429`. */
let forcedRecovery: 'TOO_MANY_REQUESTS' | null = null;
/** O token fixo de definição de senha que o mock oferece a cada partida (4.1), para abrir a página à mão. */
export const MOCK_ACCOUNT_SETUP_TOKEN = 'mock-definir-senha';
/** Os tokens de definição de senha válidos (4.1). */
const accountSetupTokens = new Set<string>([MOCK_ACCOUNT_SETUP_TOKEN]);
let accountSetupSeq = 0;
/** Os tokens de troca de e-mail válidos (2.9): a conta (e-mail atual) e o e-mail novo. Um por conta: o pedido novo substitui. */
const emailChangeTokens = new Map<string, { email: string; newEmail: string }>();
let lastEmailChangeToken: string | null = null;
let emailChangeSeq = 0;
/** Resposta forçada das rotas da Conta (testes e mock manual): `429` ou rede. */
let forcedAccount: 'TOO_MANY_REQUESTS' | null = null;
/** Resposta forçada da exclusão da conta (2.10): `503` ou `404`. */
let forcedDeletion: 'ACCOUNT_DELETION_FAILED' | 'NOT_FOUND' | null = null;

/** Esquece as contas, a sessão e as confirmações do mock (testes). */
export function resetMockStudents() {
  mockAccounts.clear();
  mockSession = null;
  mockStaffAccounts.clear();
  for (const [email, account] of initialStaffAccounts()) mockStaffAccounts.set(email, account);
  mockStaffSession = null;
  staffAccountSeq = 0;
  confirmedEmails.clear();
  confirmationTokens.clear();
  lastConfirmationToken = null;
  forcedResend = null;
  forcedLogin = null;
  overdueEmails.clear();
  passwordResetTokens.clear();
  lastPasswordResetToken = null;
  forcedRecovery = null;
  accountSetupTokens.clear();
  accountSetupTokens.add(MOCK_ACCOUNT_SETUP_TOKEN);
  forcedStageLocked = false;
  emailChangeTokens.clear();
  lastEmailChangeToken = null;
  forcedAccount = null;
  forcedDeletion = null;
  forcedUsage = null;
  usageEmpty = false;
  forcedContent = null;
  contentEmpty = false;
  resetMockDrafts();
}

/** Força a resposta da exclusão da conta: `503 ACCOUNT_DELETION_FAILED`, `404 NOT_FOUND` ou nada. */
export function forceMockDeletion(code: 'ACCOUNT_DELETION_FAILED' | 'NOT_FOUND' | null) {
  forcedDeletion = code;
}

/** Se a conta ainda existe no mock (2.10). */
export function mockAccountExists(email: string): boolean {
  return mockAccounts.has(email.toLowerCase());
}

/** O token do último link de troca de e-mail emitido pelo mock (2.9). */
export function mockEmailChangeToken(): string | null {
  return lastEmailChangeToken;
}

/** Força a resposta da troca de senha, do pedido de troca de e-mail e do PATCH do perfil: `429` ou nada. */
export function forceMockAccount(code: 'TOO_MANY_REQUESTS' | null) {
  forcedAccount = code;
}

/** Uma conta extra no mock, sem sessão (o e-mail que outra conta já tem, nos testes). */
export function seedMockAccount(email: string, password: string) {
  const key = email.toLowerCase();
  mockAccounts.set(key, {
    password,
    student: { email: key, name: null, pronounSet: null, emailConfirmed: true, emailConfirmationOverdue: false },
    deactivated: false,
  });
  confirmedEmails.add(key);
}

/** Marca que o prazo de 7 dias para confirmar o e-mail da conta já passou. */
export function markMockConfirmationOverdue(email: string) {
  overdueEmails.add(email.toLowerCase());
}

/** O token do último link de redefinição de senha emitido pelo mock. */
export function mockPasswordResetToken(): string | null {
  return lastPasswordResetToken;
}

/** Emite um link de definição de senha para uma conta convidada da equipe (4.1); devolve o token. */
export function seedMockAccountSetup(): string {
  accountSetupSeq += 1;
  const token = `mock-definir-senha-${accountSetupSeq}`;
  accountSetupTokens.add(token);
  return token;
}

/** Força a resposta do pedido de recuperação: `429 TOO_MANY_REQUESTS` ou nada. */
export function forceMockRecovery(code: 'TOO_MANY_REQUESTS' | null) {
  forcedRecovery = code;
}

/** O perfil como a API o devolve agora: a confirmação e o prazo dela. */
function currentProfile(student: MockStudent): MockStudent {
  const emailConfirmed = confirmedEmails.has(student.email);
  return { ...student, emailConfirmed, emailConfirmationOverdue: !emailConfirmed && overdueEmails.has(student.email) };
}

/** Força a resposta do login: `429 LOGIN_THROTTLED` ou nada. */
export function forceMockLogin(code: 'LOGIN_THROTTLED' | null) {
  forcedLogin = code;
}

/** Desativa a conta do mock (o login com a senha certa passa a dar 403). */
export function deactivateMockAccount(email: string) {
  const account = mockAccounts.get(email.toLowerCase());
  if (account) account.deactivated = true;
}

/** Desativa a conta da equipe do mock (o login com a senha certa passa a dar 403) e encerra a sessão dela. */
export function deactivateMockStaff(email: string) {
  const account = mockStaffAccounts.get(email.toLowerCase());
  if (!account) return;
  account.deactivated = true;
  account.staff = { ...account.staff, contentApprover: false };
  revokeMockStaffSession(account);
}

/** Reativa a conta da equipe do mock por fora (testes da 4.3): a sessão encerrada não volta. */
export function reactivateMockStaff(email: string) {
  const account = mockStaffAccounts.get(email.toLowerCase());
  if (account) account.deactivated = false;
}

/** A desativação encerra a sessão da conta: nem a reativação a revive (4.3). */
function revokeMockStaffSession(account: MockStaffAccount) {
  if (mockStaffSession?.email === account.staff.email) mockStaffSession.revoked = true;
}

/** Cria uma conta da equipe ativa no mock, com a `MOCK_STAFF_PASSWORD` (testes da 4.3). */
export function seedMockStaff(email: string, name: string, role: MockStaff['role'], contentApprover = false): string {
  staffAccountSeq += 1;
  const id = `656e0000000000000000${staffAccountSeq.toString(16).padStart(4, '0')}`;
  const key = email.toLowerCase();
  mockStaffAccounts.set(key, {
    id,
    password: MOCK_STAFF_PASSWORD,
    staff: { name, email: key, role, contentApprover },
    deactivated: false,
  });
  return id;
}

/** Liga ou desliga a marca de Aprovador de conteúdo por fora (8.9): vale na próxima requisição da conta. */
export function setMockContentApprover(email: string, contentApprover: boolean) {
  const account = mockStaffAccounts.get(email.toLowerCase());
  if (account) account.staff = { ...account.staff, contentApprover };
}

/** Encerra a sessão da equipe do mock por fora do App (as 12 horas que venceram no servidor). */
export function expireMockStaffSession() {
  mockStaffSession = null;
}

/** Encerra a sessão do mock por fora do App (a sessão que venceu no servidor). */
export function expireMockSession() {
  mockSession = null;
}

/** Um `sessionToken` falso para o Android: 43 caracteres base64url, o formato do token da API. */
let tokenSeq = 0;
function mockSessionToken(): string {
  tokenSeq += 1;
  return `mock${Date.now().toString(36)}${tokenSeq}`.padEnd(43, '0').slice(0, 43);
}

/** Abre a sessão do mock para o Aluno e monta a resposta do cadastro e do login. */
function openMockSession(student: MockStudent, client: 'web' | 'android') {
  const token = client === 'android' ? mockSessionToken() : null;
  mockSession = { student, token };
  // No web, o cookie é um só: a sessão nova troca a da equipe.
  if (client === 'web') mockStaffSession = null;
  const current = currentProfile(student);
  return { data: token ? { student: current, sessionToken: token } : { student: current } };
}

/** O token do último link de confirmação emitido pelo mock (cadastro ou reenvio). */
export function mockConfirmationToken(): string | null {
  return lastConfirmationToken;
}

/** Força a resposta do reenvio da confirmação: `409 EMAIL_ALREADY_CONFIRMED`, `429 TOO_MANY_REQUESTS` ou nada. */
export function forceMockResend(code: 'EMAIL_ALREADY_CONFIRMED' | 'TOO_MANY_REQUESTS' | null) {
  forcedResend = code;
}

/** Emite um token novo para o e-mail; o anterior deixa de valer, como na API. */
function issueConfirmationToken(email: string): string {
  for (const [token, owner] of confirmationTokens) if (owner === email) confirmationTokens.delete(token);
  confirmationSeq += 1;
  const token = `mock-confirmacao-${confirmationSeq}`;
  confirmationTokens.set(token, email);
  lastConfirmationToken = token;
  return token;
}

const SIGNUP_FIELDS = new Set([
  'email',
  'password',
  'birthDate',
  'name',
  'acceptedTermsVersion',
  'acceptedPrivacyVersion',
  'country',
  'visitor',
]);
const MOCK_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A regra de senha da API (`PasswordPolicy`): 8 a 64, letra e número, até 72 bytes. */
function mockPasswordOk(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const length = [...value].length;
  return (
    length >= 8 &&
    length <= 64 &&
    /\p{L}/u.test(value) &&
    /\p{Nd}/u.test(value) &&
    new TextEncoder().encode(value).length <= 72
  );
}

/** A idade em anos completos hoje, de `yyyy-MM-dd`; `null` se a data não existe, é futura ou antes de 1900. */
function mockAge(value: unknown, today = new Date()): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  const [ty, tm, td] = [today.getFullYear(), today.getMonth() + 1, today.getDate()];
  if (year < 1900 || year > ty || (year === ty && (month > tm || (month === tm && day > td)))) return null;
  return ty - year - (tm < month || (tm === month && td < day) ? 1 : 0);
}

const MOCK_COUNTRIES: ReadonlySet<string> = new Set(mockCountries.map((country: { name: string }) => country.name));

/** O `visitor` do cadastro (2.6): `deviceId` UUID e até 200 recibos de até 1024 caracteres; fora disso, 400. */
function mockVisitorOf(value: unknown): { deviceId: string; receipts: string[] } | undefined {
  if (value === undefined) return undefined;
  const visitor = value as { deviceId?: unknown; receipts?: unknown } | null;
  if (
    !visitor ||
    typeof visitor !== 'object' ||
    typeof visitor.deviceId !== 'string' ||
    !UUID.test(visitor.deviceId) ||
    !Array.isArray(visitor.receipts) ||
    visitor.receipts.length > 200 ||
    visitor.receipts.some((receipt) => typeof receipt !== 'string' || receipt.length > 1024)
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  return { deviceId: visitor.deviceId, receipts: visitor.receipts as string[] };
}

/**
 * Migra os recibos do Visitante para o Progresso da conta, como a API (2.6):
 * só os emitidos para esse `deviceId`, uma vez cada; o resto é descartado sem erro.
 */
function migrateMockReceipts(email: string, { deviceId, receipts }: { deviceId: string; receipts: string[] }) {
  const wanted = new Set(receipts);
  for (const [key, record] of firstRecords) {
    if (!wanted.has(record.receipt) || usedReceipts.has(record.receipt) || !key.startsWith(`${deviceId}|`)) continue;
    const activityKey = key.slice(deviceId.length + 1);
    const outcome = record.outcome === 'VIEWED' || record.outcome === 'SKIPPED' ? record.outcome : 'GRADED';
    if (!studentRecords.has(`${email}|${activityKey}`)) {
      studentRecords.set(`${email}|${activityKey}`, {
        activityKey,
        attemptId: record.attemptId,
        outcome,
        ...(outcome === 'GRADED' ? { resultPct: record.resultPct } : {}),
        xpAwarded: record.xp,
        studyTimeMs: 0,
      });
    }
    // Recibo usado não migra de novo.
    usedReceipts.add(record.receipt);
  }
}

/** Cadastro do Aluno adulto, como o `SignupController` e o `RegisterStudent` da API. */
async function mockSignup(request: Request) {
  const client = request.headers.get('X-Fluveny-Client');
  if (client !== 'web' && client !== 'android') throw new MockProblem(400, 'CLIENT_HEADER_REQUIRED');
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !SIGNUP_FIELDS.has(key))) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : undefined;
  const versions = [body.acceptedTermsVersion, body.acceptedPrivacyVersion];
  if (
    !MOCK_EMAIL.test(email) ||
    email.length > 254 ||
    (name !== undefined && name.length > 60) ||
    versions.some((version) => typeof version !== 'string' || !version.trim() || version.length > 16) ||
    !mockPasswordOk(body.password)
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const age = mockAge(body.birthDate);
  if (age === null) throw new MockProblem(400, 'VALIDATION_FAILED');
  if (age < 18) throw new MockProblem(422, 'AGE_BELOW_MINIMUM');
  const key = email.toLowerCase();
  if (mockAccounts.has(key)) throw new MockProblem(409, 'EMAIL_ALREADY_REGISTERED');
  const student: MockStudent = {
    email: key,
    name: name || null,
    ...(typeof body.country === 'string' ? { country: body.country } : {}),
    pronounSet: null,
    emailConfirmed: false,
    emailConfirmationOverdue: false,
  };
  const visitor = mockVisitorOf(body.visitor);
  if (body.country !== undefined && (typeof body.country !== 'string' || !MOCK_COUNTRIES.has(body.country))) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  mockAccounts.set(key, { password: body.password as string, student, deactivated: false });
  if (visitor) migrateMockReceipts(key, visitor);
  issueConfirmationToken(key);
  return openMockSession(student, client);
}

/** Entrar, como o `LoginController` da API: e-mail desconhecido e senha errada dão o mesmo 401. */
/** O corpo do login (o do Aluno e o da equipe): corpo fechado, e-mail e senha preenchidos. */
async function mockLoginBody(
  request: Request,
): Promise<{ client: 'web' | 'android'; email: string; password: string }> {
  const client = request.headers.get('X-Fluveny-Client');
  if (client !== 'web' && client !== 'android') throw new MockProblem(400, 'CLIENT_HEADER_REQUIRED');
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'email' && key !== 'password') ||
    typeof body.email !== 'string' ||
    typeof body.password !== 'string' ||
    !body.email.trim() ||
    !body.password ||
    body.email.length > 254 ||
    body.password.length > 256
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  return { client, email: body.email, password: body.password };
}

async function mockLogin(request: Request) {
  const { client, ...body } = await mockLoginBody(request);
  if (forcedLogin) throw new MockProblem(429, forcedLogin);
  const account = mockAccounts.get(body.email.trim().toLowerCase());
  if (!account || account.password !== body.password) throw new MockProblem(401, 'INVALID_CREDENTIALS');
  if (account.deactivated) throw new MockProblem(403, 'ACCOUNT_DEACTIVATED');
  return openMockSession(account.student, client);
}

/** Entrar no Painel (4.2): só a equipe; Aluno ou desconhecido e senha errada, o mesmo 401. */
async function mockStaffLogin(request: Request) {
  const { client, email, password } = await mockLoginBody(request);
  if (forcedLogin) throw new MockProblem(429, forcedLogin);
  const account = mockStaffAccounts.get(email.trim().toLowerCase());
  if (!account || account.password !== password) throw new MockProblem(401, 'INVALID_CREDENTIALS');
  if (account.deactivated) throw new MockProblem(403, 'ACCOUNT_DEACTIVATED');
  const token = client === 'android' ? mockSessionToken() : null;
  mockStaffSession = { email: account.staff.email, token, revoked: false };
  if (client === 'web') mockSession = null;
  return { data: token ? { staff: account.staff, sessionToken: token } : { staff: account.staff } };
}

/**
 * A conta da equipe da sessão do mock: 401 sem ela (403 com a do Aluno); a
 * sessão de uma conta desativada, 401 `ACCOUNT_DEACTIVATED` (4.3).
 */
function mockStaffOf(request: Request): MockStaffAccount {
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const session = mockStaffSession;
  const account = session ? mockStaffAccounts.get(session.email) : undefined;
  if (session && account && (session.token === null || bearer === session.token)) {
    if (account.deactivated) throw new MockProblem(401, 'ACCOUNT_DEACTIVATED');
    // Encerrada pela desativação e a conta já reativada: só desconhecida, como na API.
    if (session.revoked) throw new MockProblem(401, 'UNAUTHENTICATED');
    return account;
  }
  if (mockSession) throw new MockProblem(403, 'ACCESS_DENIED');
  throw new MockProblem(401, 'UNAUTHENTICATED');
}

/** "Quem sou eu" da equipe (4.2): 401 sem a sessão da equipe; 403 com a do Aluno. */
function mockStaffMe(request: Request) {
  return { data: mockStaffOf(request).staff };
}

/** O Administrador da sessão (4.3): o de `mockStaffOf`, e 403 de outro papel. */
function mockAdminOf(request: Request): MockStaffAccount {
  const account = mockStaffOf(request);
  if (account.staff.role !== 'ADMIN') throw new MockProblem(403, 'ACCESS_DENIED');
  return account;
}

/** A conta da equipe como a lista a mostra (4.3). */
function mockTeamAccount(account: MockStaffAccount): MockTeamAccount {
  const status = account.deactivated ? 'DEACTIVATED' : account.password === null ? 'INVITED' : 'ACTIVE';
  return {
    id: account.id,
    name: account.staff.name ?? null,
    email: account.staff.email,
    role: account.staff.role,
    status,
    contentApprover: account.staff.contentApprover,
  };
}

/** As contas da equipe, por nome (sem caixa, sem nome por último) e depois e-mail, como a API. */
function mockTeamAccounts(): MockTeamAccount[] {
  return [...mockStaffAccounts.values()].map(mockTeamAccount).sort((a, b) => {
    if (a.name && b.name) {
      const byName = a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
      if (byName !== 0) return byName;
    } else if (a.name || b.name) return a.name ? -1 : 1;
    return a.email < b.email ? -1 : a.email > b.email ? 1 : 0;
  });
}

// Indicadores de uso (5.1).

type MockUsage = components['schemas']['UsageIndicators'];

/** Resposta forçada das rotas de indicadores de uso (testes): o `code` do erro. */
let forcedUsage: { status: number; code: string } | null = null;
/** Sem eventos: todos os números zerados. */
let usageEmpty = false;

/** Faz as rotas de indicadores de uso responderem o erro (`null` desfaz). */
export function forceMockUsage(problem: { status: number; code: string } | null) {
  forcedUsage = problem;
}

/** Zera os números dos indicadores de uso (o período sem eventos). */
export function setMockUsageEmpty(on: boolean) {
  usageEmpty = on;
}

const MOCK_ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** O dia como número (UTC), ou `null` se não é uma data que existe. */
function mockDayNumber(text: string | null): number | null {
  const match = text ? MOCK_ISO_DAY.exec(text) : null;
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.getTime() / 86_400_000;
}

/** O período da query, validado como a API (`UsagePeriod`), e quantos dias tem. */
function mockUsagePeriod(request: Request): { from: string; to: string; days: number } {
  mockAdminOf(request);
  if (forcedUsage) throw new MockProblem(forcedUsage.status, forcedUsage.code);
  const params = new URL(request.url, 'http://mock').searchParams;
  const from = params.get('from');
  const to = params.get('to');
  const start = mockDayNumber(from);
  const end = mockDayNumber(to);
  const today = mockDayNumber(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()),
  )!;
  if (start === null || end === null || start > end || end > today || end - start + 1 > 366) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  return { from: from!, to: to!, days: end - start + 1 };
}

/** Uma casa decimal, como a API; nulo com denominador zero. */
function mockRatio(part: number, whole: number, scale = 1): number | null {
  return whole === 0 ? null : Math.round((part * scale * 10) / whole) / 10;
}

/** Os números do período: fixos por dia (zeros com `setMockUsageEmpty`). */
function mockUsage(period: { from: string; to: string; days: number }): MockUsage {
  const n = usageEmpty ? 0 : period.days;
  const students = 3 * n;
  const fromVisitor = 2 * n;
  const stage1 = 4 * n;
  const answered = 5 * n;
  const skipped = n;
  const confidence = [0, 0, n, n, 2 * n];
  const overall = [0, 0, 0, 2 * n, 2 * n];
  const responses = 4 * n;
  const sum = (scores: number[]) => scores.reduce((total, count, index) => total + count * (index + 1), 0);
  const activeFrom = new Date((mockDayNumber(period.to)! - 6) * 86_400_000).toISOString().slice(0, 10);
  return {
    from: period.from,
    to: period.to,
    activeFrom,
    successMetrics: {
      sm1UnitWithin30DaysPct: mockRatio(n, students, 100),
      sm2VisitorConversionPct: mockRatio(fromVisitor, stage1, 100),
      sm3Registrations: students,
      sm4ReturnPct: mockRatio(2 * n, students, 100),
      sm5SpeechAnsweredPct: mockRatio(answered, answered + skipped, 100),
      sm6ConfidencePct: mockRatio(3 * n, responses, 100),
    },
    registrations: { students, fromVisitor },
    visitors: { sessions: 6 * n, stage1Completions: stage1 },
    progress: {
      activeStudents: Math.min(students, 2 * Math.min(n, 7)),
      stageCompletions: 2 * n,
      unitCompletions: n,
      averageActivityDays: mockRatio(3 * n, 2 * n),
    },
    speech: { answered, skipped },
    survey: {
      responses,
      averageConfidence: mockRatio(sum(confidence), responses),
      averageOverall: mockRatio(sum(overall), responses),
      confidence: confidence.map((count, index) => ({ score: index + 1, count })),
      overall: overall.map((count, index) => ({ score: index + 1, count })),
    },
  };
}

/** A planilha do período, no formato da API (`UsageReports.csv`), com os rótulos da tela. */
function mockUsageCsv(usage: MockUsage): string {
  const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const cell = (value: { kind: string; value: number | null }) =>
    value.value === null ? '' : value.kind === 'count' ? String(value.value) : value.value.toFixed(1).replace('.', ',');
  const lines = [`Período;${br(usage.from)} a ${br(usage.to)}`];
  for (const group of USAGE_GROUPS) for (const row of group.rows) lines.push(`${row.label};${cell(row.read(usage))}`);
  for (const { score, count } of usage.survey.confidence) lines.push(`Confiança: respostas com nota ${score};${count}`);
  for (const { score, count } of usage.survey.overall) lines.push(`Nota geral: respostas com nota ${score};${count}`);
  return `\uFEFF${lines.map((line) => `${line}\r\n`).join('')}`;
}

// Indicadores de conteúdo (5.2).

type MockContentActivity = components['schemas']['ContentActivityIndicators'];

let forcedContent: { status: number; code: string } | null = null;
let contentEmpty = false;

/** Faz a rota de indicadores de conteúdo responder o erro (`null` desfaz). */
export function forceMockContent(problem: { status: number; code: string } | null) {
  forcedContent = problem;
}

/** A Unidade sem eventos: a lista vazia. */
export function setMockContentEmpty(on: boolean) {
  contentEmpty = on;
}

function mockContentActivity(
  activityKey: string,
  activityType: string,
  started: number,
  numbers: Partial<MockContentActivity>,
): MockContentActivity {
  return {
    activityKey,
    activityType,
    started,
    firstCompletions: 0,
    averageResultPct: null,
    firstAttemptErrorPct: null,
    abandonmentPct: null,
    extraHelpPct: null,
    cantSpeakPct: null,
    ...numbers,
  };
}

/** Os números fixos da `unit-1`, na ordem de `activityKey`, como a API. */
export const MOCK_CONTENT_ACTIVITIES: readonly MockContentActivity[] = [
  mockContentActivity('pv-about-you', 'choice', 8, {
    firstCompletions: 7,
    averageResultPct: 71.4,
    firstAttemptErrorPct: 42.9,
    abandonmentPct: 12.5,
    extraHelpPct: 0,
  }),
  mockContentActivity('pv-gaps', 'gaps', 7, {
    firstCompletions: 5,
    averageResultPct: 60,
    firstAttemptErrorPct: 80,
    abandonmentPct: 28.6,
    extraHelpPct: 0,
  }),
  mockContentActivity('pv-greeting', 'choice', 10, {
    firstCompletions: 10,
    averageResultPct: 95,
    firstAttemptErrorPct: 10,
    abandonmentPct: 0,
    extraHelpPct: 0,
  }),
  mockContentActivity('pv-old-key', 'speech', 3, {
    firstCompletions: 3,
    averageResultPct: 100,
    firstAttemptErrorPct: 0,
    abandonmentPct: 0,
    extraHelpPct: 0,
    cantSpeakPct: 66.7,
  }),
  // Iniciada só por Visitantes: a linha existe, sem números de Aluno.
  mockContentActivity('pv-thanks', 'choice', 0, {}),
];

function mockContentIndicators(request: Request) {
  mockStaffOf(request);
  if (forcedContent) throw new MockProblem(forcedContent.status, forcedContent.code);
  // Como a API: o `unitKey` volta como veio (sem aparar), e vazio ou só espaços é 400.
  const unitKey = new URL(request.url, 'http://mock').searchParams.get('unitKey') ?? '';
  if (unitKey.trim() === '') throw new MockProblem(400, 'VALIDATION_FAILED');
  const activities = unitKey === 'unit-1' && !contentEmpty ? [...MOCK_CONTENT_ACTIVITIES] : [];
  return { data: { unitKey, activities } };
}

/** A conta da equipe pelo `id` do caminho (`/team/accounts/{id}/...`). */
function mockStaffById(request: Request): MockStaffAccount | undefined {
  const segments = new URL(request.url, 'http://mock').pathname.split('/');
  const id = segments[segments.length - 2];
  return [...mockStaffAccounts.values()].find((account) => account.id === id);
}

/** `POST /team/accounts` (4.3): a conta `INVITED` e o link de definição de senha. */
async function mockCreateTeamAccount(request: Request) {
  mockAdminOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'name' && key !== 'email' && key !== 'role') ||
    typeof body.name !== 'string' ||
    !body.name.trim() ||
    body.name.trim().length > 60 ||
    typeof body.email !== 'string' ||
    !MOCK_EMAIL.test(body.email) ||
    body.email.length > 254 ||
    (body.role !== 'ADMIN' && body.role !== 'CONTENT_CREATOR')
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const email = body.email.trim().toLowerCase();
  if (mockAccounts.has(email) || mockStaffAccounts.has(email)) throw new MockProblem(409, 'EMAIL_TAKEN');
  staffAccountSeq += 1;
  const account: MockStaffAccount = {
    id: `656e0000000000000000${staffAccountSeq.toString(16).padStart(4, '0')}`,
    password: null,
    staff: { name: body.name.trim(), email, role: body.role, contentApprover: false },
    deactivated: false,
  };
  mockStaffAccounts.set(email, account);
  seedMockAccountSetup();
  return { data: mockTeamAccount(account) };
}

/** `POST /team/accounts/{id}/deactivate` (4.3): a própria conta e o último Administrador ativo, 409. */
function mockDeactivateTeamAccount(request: Request): undefined {
  const admin = mockAdminOf(request);
  const account = mockStaffById(request);
  if (!account || account.deactivated) throw new MockProblem(404, 'NOT_FOUND');
  if (account === admin) throw new MockProblem(409, 'SELF_DEACTIVATION');
  const active = (candidate: MockStaffAccount) =>
    candidate.staff.role === 'ADMIN' && !candidate.deactivated && candidate.password !== null;
  if (active(account) && [...mockStaffAccounts.values()].filter(active).length <= 1) {
    throw new MockProblem(409, 'LAST_ACTIVE_ADMIN');
  }
  account.deactivated = true;
  // Como a API (8.9): a desativação tira a marca de Aprovador, e reativar não a devolve.
  account.staff = { ...account.staff, contentApprover: false };
  revokeMockStaffSession(account);
  return undefined;
}

/** Resposta forçada da marca de Aprovador (testes da 8.9): o `code` do erro. */
let forcedApprover: { status: number; code: string } | null = null;

/** Faz `PUT /team/accounts/{id}/content-approver` responder o erro (testes); `null` volta ao normal. */
export function forceMockContentApprover(problem: { status: number; code: string } | null) {
  forcedApprover = problem;
}

/**
 * `PUT /team/accounts/{id}/content-approver` (8.9): só o Administrador; conta ativa ou convidada
 * (desativada ou inexistente, 404); corpo fechado `{contentApprover: boolean}` (senão 400); 204.
 */
async function mockSetContentApprover(request: Request): Promise<undefined> {
  mockAdminOf(request);
  if (forcedApprover) throw new MockProblem(forcedApprover.status, forcedApprover.code);
  const account = mockStaffById(request);
  if (!account || account.deactivated) throw new MockProblem(404, 'NOT_FOUND');
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    typeof body.contentApprover !== 'boolean' ||
    Object.keys(body).some((key) => key !== 'contentApprover')
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  account.staff = { ...account.staff, contentApprover: body.contentApprover };
  return undefined;
}

/** `POST /team/accounts/{id}/reactivate` (4.3): volta a `ACTIVE` ou, sem senha, a `INVITED` com link novo. */
function mockReactivateTeamAccount(request: Request): undefined {
  mockAdminOf(request);
  const account = mockStaffById(request);
  if (!account || !account.deactivated) throw new MockProblem(404, 'NOT_FOUND');
  account.deactivated = false;
  if (account.password === null) seedMockAccountSetup();
  return undefined;
}

/** Sair: sempre 204; encerra a sessão do mock (do Aluno ou da equipe) se ela for a da requisição. */
function mockLogout(request: Request): undefined {
  const client = request.headers.get('X-Fluveny-Client');
  if (client !== 'web' && client !== 'android') throw new MockProblem(400, 'CLIENT_HEADER_REQUIRED');
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (mockSession && (mockSession.token === null || bearer === mockSession.token)) mockSession = null;
  if (mockStaffSession && (mockStaffSession.token === null || bearer === mockStaffSession.token)) {
    mockStaffSession = null;
  }
  return undefined;
}

/** O Aluno da sessão do mock; sem sessão (ou com outro Bearer), `401`. */
function mockStudentOf(request: Request): MockStudent {
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!mockSession || (mockSession.token !== null && bearer !== mockSession.token)) {
    throw new MockProblem(401, 'UNAUTHENTICATED');
  }
  return currentProfile(mockSession.student);
}

/** `POST /auth/password-recovery`: 202 sempre; só conta ativa e confirmada recebe o token. */
async function mockRequestPasswordRecovery(request: Request): Promise<undefined> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'email') ||
    typeof body.email !== 'string' ||
    !MOCK_EMAIL.test(body.email.trim()) ||
    body.email.length > 254
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (forcedRecovery) throw new MockProblem(429, forcedRecovery);
  const email = body.email.trim().toLowerCase();
  const account = mockAccounts.get(email);
  const staff = mockStaffAccounts.get(email);
  if ((account && !account.deactivated && confirmedEmails.has(email)) || (staff && !staff.deactivated)) {
    passwordResetSeq += 1;
    const token = `mock-redefinicao-${passwordResetSeq}`;
    passwordResetTokens.set(token, email);
    lastPasswordResetToken = token;
  }
  return undefined;
}

/** `POST /auth/password-reset`: 204; senha fora da regra, 400 sem gastar o token; token desconhecido ou usado, 410. */
async function mockResetPassword(request: Request): Promise<undefined> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'token' && key !== 'password') ||
    typeof body.token !== 'string' ||
    !body.token.trim() ||
    body.token.length > 128 ||
    !mockPasswordOk(body.password)
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const email = passwordResetTokens.get(body.token);
  const account = email ? (mockAccounts.get(email) ?? mockStaffAccounts.get(email)) : undefined;
  if (!email || !account) throw new MockProblem(410, 'PASSWORD_RESET_LINK_INVALID');
  account.password = body.password as string;
  for (const [token, owner] of passwordResetTokens) if (owner === email) passwordResetTokens.delete(token);
  if (mockSession?.student.email === email) mockSession = null;
  if (mockStaffSession?.email === email) mockStaffSession = null;
  return undefined;
}

/** `POST /auth/password-setup` (4.1): 204; senha fora da regra, 400 sem gastar o token; token desconhecido ou usado, 410. */
async function mockSetUpPassword(request: Request): Promise<undefined> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'token' && key !== 'password') ||
    typeof body.token !== 'string' ||
    !body.token.trim() ||
    body.token.length > 128 ||
    !mockPasswordOk(body.password)
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (!accountSetupTokens.delete(body.token)) throw new MockProblem(410, 'ACCOUNT_SETUP_LINK_INVALID');
  return undefined;
}

/** `POST /account/email-confirmation`: pública; token de uso único, desconhecido ou usado dá 410. */
async function mockConfirmEmail(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'token') ||
    typeof body.token !== 'string' ||
    !body.token.trim() ||
    body.token.length > 128
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const email = confirmationTokens.get(body.token);
  if (!email) throw new MockProblem(410, 'CONFIRMATION_LINK_INVALID');
  confirmationTokens.delete(body.token);
  confirmedEmails.add(email);
  return { data: null, message: 'E-mail confirmado.' };
}

/** `POST /students/me/email-confirmation`: 202; já confirmado, 409; `forceMockResend` força 409 ou 429. */
function mockResendConfirmation(request: Request): undefined {
  const client = request.headers.get('X-Fluveny-Client');
  if (client !== 'web' && client !== 'android') throw new MockProblem(403, 'CLIENT_HEADER_REQUIRED');
  const student = mockStudentOf(request);
  if (forcedResend === 'TOO_MANY_REQUESTS') throw new MockProblem(429, 'TOO_MANY_REQUESTS');
  if (forcedResend === 'EMAIL_ALREADY_CONFIRMED' || student.emailConfirmed) {
    throw new MockProblem(409, 'EMAIL_ALREADY_CONFIRMED');
  }
  issueConfirmationToken(student.email);
  return undefined;
}

/** Grava o perfil do Aluno da sessão na conta e na sessão do mock. */
function saveMockStudent(updated: MockStudent): MockStudent {
  mockSession = { ...mockSession!, student: updated };
  const account = mockAccounts.get(updated.email);
  if (account) account.student = updated;
  return currentProfile(updated);
}

const PROFILE_FIELDS = new Set(['name', 'country', 'pronounSet']);

/** `PATCH /students/me` (2.9): nome, país e pronomes, todos opcionais, ao menos um; `null` limpa. */
async function mockUpdateProfile(request: Request) {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).length === 0 ||
    Object.keys(body).some((key) => !PROFILE_FIELDS.has(key)) ||
    ('pronounSet' in body &&
      !(body.pronounSet === null || ['HE', 'SHE', 'THEY'].includes(body.pronounSet as string))) ||
    ('name' in body &&
      body.name !== null &&
      (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 60)) ||
    ('country' in body &&
      body.country !== null &&
      (typeof body.country !== 'string' || !MOCK_COUNTRIES.has(body.country)))
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (forcedAccount) throw new MockProblem(429, forcedAccount);
  const updated: MockStudent = { ...student };
  if ('pronounSet' in body) updated.pronounSet = body.pronounSet as MockStudent['pronounSet'];
  if ('name' in body) updated.name = body.name === null ? null : (body.name as string).trim();
  if ('country' in body) updated.country = body.country as string | null;
  return { data: saveMockStudent(updated) };
}

/** A conta da sessão com a senha conferida: errada, 400 `CURRENT_PASSWORD_INVALID` (nunca 401). */
function mockAccountWithPassword(student: MockStudent, password: unknown): MockAccount {
  const account = mockAccounts.get(student.email);
  if (!account || typeof password !== 'string' || account.password !== password) {
    throw new MockProblem(400, 'CURRENT_PASSWORD_INVALID');
  }
  return account;
}

/** `POST /students/me/password` (2.9): 204; a sessão desta requisição segue. */
async function mockChangePassword(request: Request): Promise<undefined> {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'currentPassword' && key !== 'newPassword') ||
    typeof body.currentPassword !== 'string' ||
    !mockPasswordOk(body.newPassword)
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (forcedAccount) throw new MockProblem(429, forcedAccount);
  const account = mockAccountWithPassword(student, body.currentPassword);
  account.password = body.newPassword as string;
  return undefined;
}

/** `POST /students/me/deletion` (2.10): 204; apaga a conta e encerra a sessão. */
async function mockDeleteAccount(request: Request): Promise<undefined> {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'currentPassword') ||
    typeof body.currentPassword !== 'string' ||
    !body.currentPassword
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (forcedDeletion === 'NOT_FOUND') throw new MockProblem(404, 'NOT_FOUND');
  if (forcedAccount) throw new MockProblem(429, forcedAccount);
  mockAccountWithPassword(student, body.currentPassword);
  if (forcedDeletion) throw new MockProblem(503, forcedDeletion);
  mockAccounts.delete(student.email);
  confirmedEmails.delete(student.email);
  // Como a API (3.9): o Progresso, a conclusão da Unidade e os Badges da conta saem com ela.
  for (const key of [...studentRecords.keys()]) if (key.startsWith(`${student.email}|`)) studentRecords.delete(key);
  unitCompletions.delete(student.email);
  studentBadges.delete(student.email);
  // A resposta da pesquisa também (3.10).
  surveyResponses.delete(student.email);
  mockSession = null;
  return undefined;
}

/** `POST /students/me/email` (2.9): 202 e o `pendingEmail`; o pedido novo substitui o anterior. */
async function mockRequestEmailChange(request: Request): Promise<undefined> {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const newEmail = typeof body?.newEmail === 'string' ? body.newEmail.trim().toLowerCase() : '';
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'currentPassword' && key !== 'newEmail') ||
    typeof body.currentPassword !== 'string' ||
    !MOCK_EMAIL.test(newEmail) ||
    newEmail.length > 254 ||
    newEmail === student.email
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (forcedAccount) throw new MockProblem(429, forcedAccount);
  mockAccountWithPassword(student, body.currentPassword);
  if (mockAccounts.has(newEmail)) throw new MockProblem(409, 'EMAIL_ALREADY_REGISTERED');
  for (const [token, owner] of emailChangeTokens) if (owner.email === student.email) emailChangeTokens.delete(token);
  emailChangeSeq += 1;
  const token = `mock-troca-${emailChangeSeq}`;
  emailChangeTokens.set(token, { email: student.email, newEmail });
  lastEmailChangeToken = token;
  saveMockStudent({ ...student, pendingEmail: newEmail });
  return undefined;
}

/** `POST /account/email-change/confirm` (2.9): pública; 204; token desconhecido ou usado, 410; e-mail tomado, 409. */
async function mockConfirmEmailChange(request: Request): Promise<undefined> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => key !== 'token') ||
    typeof body.token !== 'string' ||
    !body.token.trim() ||
    body.token.length > 128
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const change = emailChangeTokens.get(body.token);
  const account = change ? mockAccounts.get(change.email) : undefined;
  if (!change || !account) throw new MockProblem(410, 'EMAIL_CHANGE_LINK_INVALID');
  emailChangeTokens.delete(body.token);
  if (mockAccounts.has(change.newEmail)) {
    account.student = { ...account.student, pendingEmail: null };
    if (mockSession?.student.email === change.email) mockSession = { ...mockSession, student: account.student };
    throw new MockProblem(409, 'EMAIL_ALREADY_REGISTERED');
  }
  mockAccounts.delete(change.email);
  account.student = { ...account.student, email: change.newEmail, pendingEmail: null };
  mockAccounts.set(change.newEmail, account);
  confirmedEmails.add(change.newEmail);
  if (mockSession?.student.email === change.email) mockSession = { ...mockSession, student: account.student };
  return undefined;
}

/** `PUT /students/me/dialogue-answers` (2.9): 204; só o campo que o Diálogo da versão pergunta. */
async function mockSaveDialogueAnswers(request: Request): Promise<undefined> {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const activity = stage1Activities.find((item) => item.activityKey === body?.activityKey);
  const asks = new Set(
    activity?.type === 'dialogue' ? activity.lines.map((line) => line.ask).filter((ask) => ask !== undefined) : [],
  );
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => !['versionId', 'activityKey', 'name', 'country'].includes(key)) ||
    body.versionId !== VERSION_ID ||
    (body.name === undefined && body.country === undefined) ||
    (body.name !== undefined &&
      (!asks.has('name') || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 60)) ||
    (body.country !== undefined &&
      (!asks.has('country') || typeof body.country !== 'string' || !MOCK_COUNTRIES.has(body.country)))
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const updated: MockStudent = { ...student };
  if (typeof body.name === 'string') updated.name = body.name.trim();
  if (typeof body.country === 'string') updated.country = body.country;
  saveMockStudent(updated);
  return undefined;
}

/** Os campos do avatar (3.2), no formato do contrato. */
const AVATAR_FIELDS = ['skinTone', 'height', 'hair', 'eyes'] as const;

/**
 * `PUT /students/me/avatar-choices` (3.2): 204; como a API, só o Avatar da
 * versão, com todos os campos das features dele e nenhum outro, cada um com o
 * `value` de uma opção da feature. Grava no perfil, campo a campo.
 */
async function mockSaveAvatarChoices(request: Request): Promise<undefined> {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const activity = [...stage1Activities, ...choiceVariantActivities].find(
    (item) => item.activityKey === body?.activityKey,
  );
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => !['versionId', 'activityKey', ...AVATAR_FIELDS].includes(key)) ||
    body.versionId !== VERSION_ID ||
    activity?.type !== 'avatar' ||
    AVATAR_FIELDS.some((field) => {
      const feature = activity.features.find((item) => item.field === field);
      const value = body[field];
      if (!feature) return value !== undefined;
      return typeof value !== 'string' || !feature.options.some((option) => option.value === value);
    })
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const avatar = { ...student.avatar };
  for (const field of AVATAR_FIELDS) {
    if (typeof body[field] === 'string') avatar[field] = body[field];
  }
  saveMockStudent({ ...student, avatar });
  return undefined;
}

/** O `itemKey` do Swipe (3.4), como o `SwipeChoices` da API. */
const ITEM_KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;

/**
 * `PUT /students/me/swipe-choices` (3.4): 204; como a API, corpo fechado, só o
 * Swipe da versão, com `choices` trazendo exatamente os `itemKey` dos cartões,
 * cada um com `like` ou `dislike`. Grava no `likes` do perfil, item a item.
 */
async function mockSaveSwipeChoices(request: Request): Promise<undefined> {
  const student = mockStudentOf(request);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const activity = findMockActivity(body?.activityKey);
  const choices = body?.choices as Record<string, unknown> | null | undefined;
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).some((key) => !['versionId', 'activityKey', 'choices'].includes(key)) ||
    body.versionId !== VERSION_ID ||
    activity?.type !== 'swipe' ||
    !choices ||
    typeof choices !== 'object' ||
    Array.isArray(choices) ||
    Object.keys(choices).some((key) => !ITEM_KEY.test(key)) ||
    Object.keys(choices).length !== activity.items.length ||
    activity.items.some((item) => choices[item.itemKey] !== 'like' && choices[item.itemKey] !== 'dislike')
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const likes = { ...student.likes };
  for (const item of activity.items) likes[item.itemKey] = choices[item.itemKey] as 'like' | 'dislike';
  saveMockStudent({ ...student, likes });
  return undefined;
}

// Prévia da equipe (4.4): uma Unidade com duas Versões, a publicada e uma
// candidata mais nova (só listada com a flag da homologação, que o mock
// sempre tem ligada). As Atividades vêm completas, com o gabarito (AD-6), e a
// correção da prévia não grava nada: sem recibo, Progresso, XP nem Badge.
type FullActivity = components['schemas']['Activity'];
type FullChoice = components['schemas']['ChoiceActivity'];
type FullGaps = components['schemas']['GapsActivity'];
type PreviewVersionMock = components['schemas']['PreviewVersion'];

export const MOCK_PREVIEW_PUBLISHED = VERSION_ID;
// Prefixo diferente da publicada: o hash curto (12) das duas não se repete na página Versões.
export const MOCK_PREVIEW_CANDIDATE = 'sha256:c400000000000000000000000000000000000000000000000000000000000000';

function previewChoice(
  activityKey: string,
  title: ContentText,
  items: { question: ContentText; options: [string, string][]; correct: string; justification: ContentText }[],
): FullChoice {
  return {
    activityKey,
    type: 'choice',
    variant: 'qa',
    title,
    xp: 10,
    items: items.map((item, index) => ({
      itemKey: `${activityKey}-${index + 1}`,
      question: item.question,
      options: item.options.map(([optionKey, text]) => ({ optionKey, text })),
      correctOptionKey: item.correct,
      justification: item.justification,
    })),
  };
}

const previewGreeting = previewChoice('pv-greeting', 'Say hello', [
  {
    question: 'Alex says "Hi!". What do you say?',
    options: [
      ['hello', 'Hello!'],
      ['bye', 'Goodbye!'],
    ],
    correct: 'hello',
    justification: '"Hello!" answers a greeting.',
  },
]);

const previewAboutYou = previewChoice('pv-about-you', 'About {name}', [
  {
    question: { he: 'Where is {name} from?', she: 'Where is {name} from?', they: 'Where is {name} from?' },
    options: [
      ['country', '{name} is from {country}.'],
      ['moon', '{name} is from the Moon.'],
    ],
    correct: 'country',
    justification: {
      he: 'He told Alex he is from {country}.',
      she: 'She told Alex she is from {country}.',
      they: 'They told Alex they are from {country}.',
    },
  },
]);

const previewGaps: FullGaps = {
  activityKey: 'pv-gaps',
  type: 'gaps',
  title: 'Complete',
  mode: 'typed',
  xp: 10,
  lines: ['My name is ___.'],
  items: [{ itemKey: 'pv-gaps-1', accepted: ['{name}'], justification: 'Your name goes in the gap.' }],
};

const previewBye = previewChoice('pv-bye', 'Say goodbye', [
  {
    question: 'Class is over. What do you say?',
    options: [
      ['bye', 'See you tomorrow!'],
      ['hi', 'Nice to meet you!'],
    ],
    correct: 'bye',
    justification: '"See you tomorrow!" closes the day.',
  },
]);

function previewThanks(title: ContentText): FullChoice {
  return previewChoice('pv-thanks', title, [
    {
      question: 'Alex helps you. What do you say?',
      options: [
        ['thanks', 'Thank you!'],
        ['sorry', 'Excuse me!'],
      ],
      correct: 'thanks',
      justification: '"Thank you!" answers a favor.',
    },
  ]);
}

/** A Escolha com a certa pelo gosto do Swipe (`personalized`): quem gosta de café escolhe café. */
const previewDrink: FullChoice = previewChoice('pv-drink', 'Your drink', [
  {
    question: 'What do you want to drink?',
    options: [
      ['coffee', 'Coffee, please.'],
      ['tea', 'Tea, please.'],
    ],
    correct: 'tea',
    justification: 'Pick the drink you like.',
  },
]);
previewDrink.items[0]!.personalized = [{ whenLikes: 'coffee', correctOptionKey: 'coffee' }];

function previewVersion(
  versionId: string,
  createdAt: string,
  published: boolean,
  thanksTitle: string,
): PreviewVersionMock {
  return {
    versionId,
    unitKey: 'unit-1',
    order: 1,
    title: 'Unit 1',
    createdAt,
    published,
    usefulExpressions,
    media: {},
    stages: [
      {
        stageKey: 'meet-greet',
        title: 'Meet & Greet',
        activities: [MOCK_READING_DIARY as FullActivity, previewGreeting],
      },
      { stageKey: 'about-you', title: 'About you', activities: [previewAboutYou, previewGaps] },
      { stageKey: 'see-you', title: 'See you', activities: [previewBye, previewThanks(thanksTitle)] },
      // As escolhas do Diálogo, do Avatar e do Swipe ficam só na memória da prévia.
      {
        stageKey: 'your-choices',
        title: 'Your choices',
        activities: [meetAlex as FullActivity, MOCK_AVATAR as FullActivity, MOCK_SWIPE as FullActivity, previewDrink],
      },
    ],
  };
}

// As versões gravadas da unit-1 (4.4 e 8.9), da mais recente para a mais antiga: as duas do job do
// repositório (sem autor nem aprovação) e as geradas do rascunho no Painel. A Prévia (4.4) e a página
// Versões (8.9) leem as mesmas, e a publicada é a do ponteiro. A versão gerada no mock é um hash do
// rascunho, mas a Prévia dela mostra o conteúdo de exemplo da Prévia, não o rascunho.
type MockUnitVersion = {
  versionId: string;
  unitKey: string;
  createdAt: string;
  createdBy: { id: string; name: string | null } | null;
  approval: { approvedBy: { id: string; name: string | null }; approvedAt: string } | null;
  preview: PreviewVersionMock;
};

function initialUnitVersions(): MockUnitVersion[] {
  return [
    previewVersion(MOCK_PREVIEW_CANDIDATE, '2026-12-04T13:00:00Z', false, 'Say thanks (new)'),
    previewVersion(MOCK_PREVIEW_PUBLISHED, '2026-12-01T12:00:00Z', true, 'Say thanks'),
  ].map((preview) => ({
    versionId: preview.versionId,
    unitKey: preview.unitKey,
    createdAt: preview.createdAt,
    createdBy: null,
    approval: null,
    preview,
  }));
}

let mockUnitVersions: MockUnitVersion[] = initialUnitVersions();
/** O ponteiro de cada Unidade: a versão publicada neste ambiente. */
let mockPublishedVersions = new Map<string, string>([['unit-1', MOCK_PREVIEW_PUBLISHED]]);

const isPublishedVersion = (version: MockUnitVersion) =>
  mockPublishedVersions.get(version.unitKey) === version.versionId;

function mockPreviewUnits(request: Request) {
  mockStaffOf(request);
  return {
    data: [
      {
        unitKey: 'unit-1',
        order: 1,
        title: 'Unit 1',
        versions: mockUnitVersions
          .filter((version) => version.unitKey === 'unit-1')
          .map((version) => ({
            versionId: version.versionId,
            createdAt: version.createdAt,
            published: isPublishedVersion(version),
          })),
      },
    ],
  };
}

function mockPreviewVersionOf(request: Request): PreviewVersionMock {
  mockStaffOf(request);
  const id = decodeURIComponent(new URL(request.url).pathname.split('/')[6] ?? '');
  const version = mockUnitVersions.find((entry) => entry.versionId === id);
  if (!version) throw new MockProblem(404, 'UNIT_VERSION_NOT_FOUND');
  return { ...version.preview, published: isPublishedVersion(version) };
}

/** O texto aceito da variante do pronome, com os tokens (como o App manda a lacuna digitada). */
const previewPronoun = (pronoun: unknown) => (pronoun === 'HE' ? 'he' : pronoun === 'SHE' ? 'she' : 'they');
const previewForm = (text: ContentText, pronoun: unknown) =>
  chooseVariant(text, previewPronoun(pronoun)).trim().toLowerCase();

/**
 * A correção da prévia no mock, como a rota da API: a Escolha e a Lacuna
 * digitada da Versão; Tipo sem correção é `400 INVALID_ANSWER`. Sempre com o
 * `expected` e as justificativas, e 0 XP.
 */
async function mockPreviewAttempt(request: Request): Promise<{ data: AttemptResult }> {
  const version = mockPreviewVersionOf(request);
  const body = (await request.json().catch(() => null)) as PreviewAttemptBody | null;
  const activity = version.stages
    .flatMap((stage) => stage.activities)
    .find((entry) => entry.activityKey === body?.activityKey);
  if (!body || !activity) throw new MockProblem(404, 'NOT_FOUND');
  return { data: gradePreview(activity, body) };
}

type PreviewAttemptBody = {
  activityKey?: unknown;
  answer?: { type?: unknown; items?: unknown };
  vars?: Record<string, unknown>;
  pronounSet?: unknown;
  draftRevision?: unknown;
  activityRevision?: unknown;
};

/** A correção da prévia (da Versão, 4.4, e do rascunho, 8.8): a Escolha e as Lacunas. */
function gradePreview(activity: FullActivity, body: PreviewAttemptBody): AttemptResult {
  const given = new Map<string, Record<string, unknown>>();
  for (const item of Array.isArray(body.answer?.items) ? (body.answer.items as Record<string, unknown>[]) : []) {
    if (typeof item?.itemKey === 'string') given.set(item.itemKey, item);
  }
  let items: { itemKey: string; correct: boolean; justification?: ContentText }[];
  let expected: AttemptResult['expected'];
  if (activity.type === 'choice' && body.answer?.type === 'choice') {
    // A certa pelo gosto enviado (`likes.<item>` = like), como o `Grader` da API.
    const right = (item: (typeof activity.items)[number]) =>
      item.personalized?.find((entry) => body.vars?.[`likes.${entry.whenLikes}`] === 'like')?.correctOptionKey ??
      item.correctOptionKey;
    items = activity.items.map((item) => ({
      itemKey: item.itemKey,
      correct: given.get(item.itemKey)?.optionKey === right(item),
      justification: item.justification,
    }));
    expected = {
      type: 'choice',
      items: activity.items.map((item) => ({ itemKey: item.itemKey, optionKey: right(item) })),
    };
  } else if (activity.type === 'gaps' && body.answer?.type === 'gaps') {
    items = activity.items.map((item) => {
      const value = given.get(item.itemKey)?.value;
      return {
        itemKey: item.itemKey,
        correct:
          typeof value === 'string' &&
          item.accepted.some((text) => previewForm(text, body.pronounSet) === value.trim().toLowerCase()),
        ...(item.justification === undefined ? {} : { justification: item.justification }),
      };
    });
    expected = {
      type: 'gaps',
      items: activity.items.map((item) => ({
        itemKey: item.itemKey,
        value: chooseVariant(item.accepted[0]!, previewPronoun(body.pronounSet)),
      })),
    };
  } else {
    throw new MockProblem(400, 'INVALID_ANSWER');
  }
  const right = items.filter((item) => item.correct).length;
  return {
    outcome: 'GRADED',
    resultPct: right === items.length ? 100 : Math.min(99, Math.round((100 * right) / items.length)),
    xpAwarded: 0,
    items,
    expected,
  };
}

// Rascunho do editor de conteúdo (8.2): as Unidades em memória, com uma de
// exemplo (`unit-1`, dois Estágios com Atividades). As rotas seguem a API da
// 8.2a: só a equipe (`mockStaffOf`), `404 DRAFTS_DISABLED` com o editor
// desligado (`forceMockDraftsDisabled`), revisão por parte (`409
// DRAFT_CONFLICT`), chaves geradas do título com sufixo e nunca reaproveitadas,
// `409 UNIT_ORDER_TAKEN`, `422 STAGE_ORDER_MISMATCH` e as pendências de Unidade
// sem Estágios e de Estágio sem Atividades. Desde a 8.3, criar (só Tipos do
// `MOCK_META` que a API aceitaria, `422 UNSUPPORTED_ACTIVITY_TYPE`), reordenar
// (`422 ACTIVITY_ORDER_MISMATCH`) e remover (`404 ACTIVITY_NOT_FOUND`) Atividade;
// a Atividade nova nasce sem título, com a pendência dele. Desde a 8.4, a
// Atividade guarda o JSON inteiro (a Escolha e as Lacunas da unit-1 vêm com o
// conteúdo de `src/test/resources/content-fixtures/units/unit-1` da API, a fixture congelada na 8.10), o PUT grava de verdade (revisão, `409`,
// `422 ACTIVITY_KEY_MISMATCH`/`ACTIVITY_TYPE_CHANGED`), `POST .../keys` gera
// chaves novas (`count`, `avoid`) e `GET /admin/content/schema` devolve o
// fixture `editor-schema.json` que o `api:sync` grava do sha do contrato. As
// pendências seguem o formato da API: a Atividade no arquivo do Estágio, no
// ponteiro `/activities/<posição>`. Desde a 8.5, o Estágio `stage-3` traz o
// Swipe real da unit-1 e um Venn real (a fixture da API), para o `swipeItemRef`.
// Desde a 8.7, a unit-1 traz as Expressões Úteis e os Badges reais
// (`unit-1-unit-content.json`, copiado de `src/test/resources/content-fixtures/units/unit-1/unit.json` da API
// no sha do contrato), `PUT .../unit-content` grava as duas listas com a revisão da
// Unidade (`409`) e as pendências `BADGE_STAGE_NOT_FOUND` e `DUPLICATE_BADGE_RULE`.
type MockDraftActivity = {
  activityKey: string;
  type: string;
  json: Record<string, unknown>;
  revision: number;
  updatedBy?: string;
  updatedAt?: string;
};
type MockDraftStage = {
  stageKey: string;
  title: string;
  completion?: string;
  revision: number;
  updatedBy: string;
  updatedAt: string;
  activities: MockDraftActivity[];
};
type MockDraftUnit = {
  unitKey: string;
  order: number;
  title: string;
  revision: number;
  updatedBy: string;
  updatedAt: string;
  stages: MockDraftStage[];
  /** O catálogo de mídia do rascunho (8.6): `mediaKey → {kind, source, url?, alt?}`. */
  catalog: Record<string, MockMediaEntry>;
  /** As Expressões Úteis e o catálogo de Badges da Unidade (8.7), como no `unit.json`. */
  usefulExpressions: unknown[];
  badges: unknown[];
};
type MockMediaEntry = { kind: string; source: string; url?: string; alt?: string };

const MOCK_DRAFT_AT = '2026-12-17T12:00:00Z';

/**
 * A Escolha `s1-vocab-mode` da unit-1 (a fixture da API, `units/unit-1/stages/stage-1.json`), com a chave e
 * o título da Atividade de exemplo do mock (`s1-greetings`, "Greetings").
 */
export function mockDraftChoice(): Record<string, unknown> {
  return {
    activityKey: 's1-greetings',
    type: 'choice',
    title: 'Greetings',
    prompt: 'Choose the right meaning.',
    items: [
      {
        itemKey: 's1-vocab-mode-roommates',
        question: 'Roommates',
        options: [
          { optionKey: 'same-class', text: 'People who are in the same class.' },
          { optionKey: 'same-space', text: 'People who live in the same space, such as an apartment or a house.' },
          { optionKey: 'same-country', text: 'People who work in the same country.' },
          { optionKey: 'related', text: 'People who are related to each other.' },
        ],
        correctOptionKey: 'same-space',
        justification: '**Roommates** share the same room or apartment, like you and Alex.',
      },
    ],
    xp: 10,
  };
}

/** As Lacunas `s1-complete-gaps` da unit-1 (a fixture da API, `units/unit-1/stages/stage-1.json`), como estão lá. */
export function mockDraftGaps(): Record<string, unknown> {
  return {
    activityKey: 's1-complete-gaps',
    type: 'gaps',
    title: 'Complete the sentences',
    prompt: 'Complete the sentences with the words below.',
    mode: 'bank',
    lines: [
      'Hello! My name is Alex. Nice to ___ you.',
      "Hi! I'm new here. What's ___ name?",
      'Nice to meet ___ too!',
      'I am from the United States. Where ___ you from?',
    ],
    items: [
      { itemKey: 's1-complete-gaps-meet', accepted: ['meet'] },
      { itemKey: 's1-complete-gaps-your', accepted: ['your'] },
      { itemKey: 's1-complete-gaps-you', accepted: ['you'] },
      { itemKey: 's1-complete-gaps-are', accepted: ['are'] },
    ],
    bank: [
      { wordKey: 'meet', text: 'meet' },
      { wordKey: 'your', text: 'your' },
      { wordKey: 'you', text: 'you' },
      { wordKey: 'are', text: 'are' },
      { wordKey: 'is', text: 'is' },
    ],
    xp: 10,
  };
}

/** O Swipe `s3-swipe` da unit-1 (a fixture da API, `units/unit-1/stages/stage-3.json`), como está lá (8.5). */
export function mockDraftSwipe(): Record<string, unknown> {
  return {
    activityKey: 's3-swipe',
    type: 'swipe',
    title: 'What do you like?',
    instruction: 'Do you like it?',
    items: [
      { itemKey: 'coffee', label: 'coffee', likeSentence: 'I like coffee.', dislikeSentence: "I don't like coffee." },
      { itemKey: 'tea', label: 'tea', likeSentence: 'I like tea.', dislikeSentence: "I don't like tea." },
      { itemKey: 'cake', label: 'cake', likeSentence: 'I like cake.', dislikeSentence: "I don't like cake." },
      {
        itemKey: 'sandwich',
        label: 'sandwich',
        likeSentence: 'I like sandwiches.',
        dislikeSentence: "I don't like sandwiches.",
      },
    ],
    menuTitle: 'Your menu',
  };
}

/**
 * O Venn `s3-compare` da fixture `venn-activity-full` da API (a unit-1 não tem Venn), que aponta para
 * os cartões do `mockDraftSwipe` (8.5).
 */
export function mockDraftVenn(): Record<string, unknown> {
  return {
    activityKey: 's3-compare',
    type: 'venn',
    title: 'Alex and you',
    prompt: 'Tap an item, then tap the area where it goes.',
    items: [
      {
        itemKey: 's3-cmp-coffee',
        swipeItemKey: 'coffee',
        label: 'coffee',
        alexLikes: true,
        sentences: {
          both: 'We both like coffee.',
          student: "I like coffee, but Alex doesn't.",
          alex: "Alex likes coffee, but I don't.",
          neither: "I don't like coffee, and Alex doesn't either.",
        },
        justification: 'Alex said: "I like coffee."',
      },
      {
        itemKey: 's3-cmp-tea',
        swipeItemKey: 'tea',
        label: 'tea',
        alexLikes: false,
        sentences: {
          both: 'We both like tea.',
          student: "I like tea, but Alex doesn't.",
          alex: "Alex likes tea, but I don't.",
          neither: "I don't like tea, and Alex doesn't either.",
        },
        justification: 'Alex said: "I don\'t like tea."',
      },
      {
        itemKey: 's3-cmp-cake',
        swipeItemKey: 'cake',
        label: 'cake',
        alexLikes: true,
        sentences: {
          both: 'We both like cake.',
          student: "I like cake, but Alex doesn't.",
          alex: "Alex likes cake, but I don't.",
          neither: "I don't like cake, and Alex doesn't either.",
        },
        justification: 'Alex said: "I like cake."',
      },
      {
        itemKey: 's3-cmp-sub',
        swipeItemKey: 'sandwich',
        label: 'sandwich',
        alexLikes: false,
        sentences: {
          both: 'We both like sandwiches.',
          student: "I like sandwiches, but Alex doesn't.",
          alex: "Alex likes sandwiches, but I don't.",
          neither: "I don't like sandwiches, and Alex doesn't either.",
        },
        justification: 'Alex said: "I don\'t like sandwiches."',
      },
    ],
    xp: 20,
  };
}

/**
 * O catálogo de mídia do rascunho de exemplo: a arte do Badge da unit-1 (8.7) e um áudio, que o campo
 * da arte do Badge (`mediaKinds: ["image"]`) não oferece.
 */
const MOCK_DRAFT_MEDIA: Record<string, MockMediaEntry> = {
  'test-person': { kind: 'image', source: 'bundled' },
  'badge-campus-explorer': { kind: 'image', source: 'bundled' },
  'test-audio': { kind: 'audio', source: 'bundled' },
};

function initialDrafts(): MockDraftUnit[] {
  const stage = (
    stageKey: string,
    title: string,
    activities: (Record<string, unknown> & { activityKey: string; type: string })[],
  ): MockDraftStage => ({
    stageKey,
    title,
    revision: 1,
    updatedBy: 'import',
    updatedAt: MOCK_DRAFT_AT,
    activities: activities.map((json) => ({ activityKey: json.activityKey, type: json.type, json, revision: 1 })),
  });
  return [
    {
      unitKey: 'unit-1',
      order: 1,
      title: 'First day of University!',
      revision: 1,
      updatedBy: 'import',
      updatedAt: MOCK_DRAFT_AT,
      catalog: structuredClone(MOCK_DRAFT_MEDIA),
      usefulExpressions: structuredClone(mockUnit1Content.usefulExpressions),
      badges: structuredClone(mockUnit1Content.badges),
      stages: [
        {
          ...stage('stage-1', 'Meet & Greet', [
            { activityKey: 's1-whats-your-name', type: 'dialogue', title: 'Meet Alex' },
            mockDraftChoice() as { activityKey: string; type: string },
          ]),
          completion: 'You can now say hello and introduce yourself, {name}.',
        },
        stage('stage-2', 'Campus tour', [
          { activityKey: 's2-places', type: 'cards', title: 'Places on campus' },
          mockDraftGaps() as { activityKey: string; type: string },
        ]),
        stage('stage-3', 'Coffee break', [
          mockDraftSwipe() as { activityKey: string; type: string },
          mockDraftVenn() as { activityKey: string; type: string },
        ]),
      ],
    },
  ];
}

let mockDrafts: MockDraftUnit[] = initialDrafts();
let draftsDisabled = false;
let draftKeySeq = 0;
/** Toda chave que já existiu (rascunho ou versão): nunca volta. */
const usedDraftKeys = new Set<string>();

/** As chaves que o `POST .../keys` devolve antes das geradas, por prefixo e na ordem (testes da 8.5b). */
let queuedDraftKeys = new Map<string, string[]>();

/**
 * As próximas chaves do `POST .../keys` para cada prefixo, na ordem (montar uma Atividade igual à da
 * fixture). Cada uma só sai se não está em uso, nem em `avoid`, como as geradas.
 */
export function queueMockDraftKeys(byPrefix: Readonly<Record<string, readonly string[]>>) {
  queuedDraftKeys = new Map(Object.entries(byPrefix).map(([prefix, keys]) => [prefix, [...keys]]));
}

/**
 * Põe as Atividades no Estágio `stageKey` da unit-1 (criado no fim, se falta), tirando antes as de
 * mesma chave de qualquer Estágio (testes de ida e volta da 8.5b).
 */
export function seedMockDraftActivities(
  stageKey: string,
  activities: readonly (Record<string, unknown> & { activityKey: string; type: string })[],
) {
  const unit = mockDrafts.find((entry) => entry.unitKey === 'unit-1')!;
  const keys = new Set(activities.map((activity) => activity.activityKey));
  for (const stage of unit.stages) stage.activities = stage.activities.filter((entry) => !keys.has(entry.activityKey));
  let stage = unit.stages.find((entry) => entry.stageKey === stageKey);
  if (!stage) {
    stage = { stageKey, title: stageKey, revision: 1, updatedBy: 'import', updatedAt: MOCK_DRAFT_AT, activities: [] };
    unit.stages.push(stage);
  }
  for (const json of activities) {
    stage.activities.push({ activityKey: json.activityKey, type: json.type, json: structuredClone(json), revision: 1 });
  }
}

/** Volta o rascunho do mock à Unidade de exemplo, com o editor ligado (testes). */
export function resetMockDrafts() {
  mockDrafts = initialDrafts();
  mockUnitVersions = initialUnitVersions();
  mockPublishedVersions = new Map([['unit-1', MOCK_PREVIEW_PUBLISHED]]);
  queuedDraftKeys = new Map();
  draftsDisabled = false;
  mediaStorageFailure = null;
  forcedPublish = null;
  forcedApprover = null;
  draftKeySeq = 0;
  usedDraftKeys.clear();
}

/** Desliga o editor (como em produção): as rotas de rascunho respondem `404 DRAFTS_DISABLED`. */
export function forceMockDraftsDisabled(disabled: boolean) {
  draftsDisabled = disabled;
}

/** Outra pessoa grava a Unidade (e o Estágio, se dado) por fora: a revisão lida fica velha (testes do 409). */
export function touchMockDraft(unitKey: string, stageKey?: string) {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  if (!unit) return;
  unit.revision += 1;
  const stage = stageKey ? unit.stages.find((entry) => entry.stageKey === stageKey) : undefined;
  if (stage) stage.revision += 1;
}

/** Outra pessoa grava a Atividade por fora: a revisão lida dela fica velha (teste do 409 no REMOVER). */
export function touchMockDraftActivity(unitKey: string, activityKey: string) {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  const activity = unit?.stages.flatMap((stage) => stage.activities).find((entry) => entry.activityKey === activityKey);
  if (activity) activity.revision += 1;
}

/** O JSON gravado da Atividade no mock (testes do PUT), ou `undefined`. */
export function mockDraftActivityJson(unitKey: string, activityKey: string): Record<string, unknown> | undefined {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  const activity = unit?.stages.flatMap((stage) => stage.activities).find((entry) => entry.activityKey === activityKey);
  return activity ? structuredClone(activity.json) : undefined;
}

/** Some com a Atividade por fora, sem subir a revisão do Estágio (testes do `ACTIVITY_NOT_FOUND` e do `ACTIVITY_ORDER_MISMATCH`). */
export function dropMockDraftActivity(unitKey: string, activityKey: string) {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  for (const stage of unit?.stages ?? []) {
    stage.activities = stage.activities.filter((activity) => activity.activityKey !== activityKey);
  }
}

/** Some com o Estágio por fora, sem subir a revisão da Unidade (testes do 404 `STAGE_NOT_FOUND` e do 422 `STAGE_ORDER_MISMATCH`). */
export function dropMockDraftStage(unitKey: string, stageKey: string) {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  if (unit) unit.stages = unit.stages.filter((stage) => stage.stageKey !== stageKey);
}

function draftsStaff(request: Request): string {
  const account = mockStaffOf(request);
  if (draftsDisabled) throw new MockProblem(404, 'DRAFTS_DISABLED');
  return account.id;
}

/** O segmento do caminho depois de `name` (`/drafts/{unitKey}` → o `unitKey`). */
function draftSegment(request: Request, name: string): string {
  const segments = new URL(request.url, 'http://mock').pathname.split('/');
  return decodeURIComponent(segments[segments.indexOf(name) + 1] ?? '');
}

function draftUnitOf(request: Request): MockDraftUnit {
  const unitKey = draftSegment(request, 'drafts');
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  if (!unit) throw new MockProblem(404, 'DRAFT_NOT_FOUND');
  return unit;
}

function draftStageOf(request: Request, unit: MockDraftUnit): MockDraftStage {
  const stageKey = draftSegment(request, 'stages');
  const stage = unit.stages.find((entry) => entry.stageKey === stageKey);
  if (!stage) throw new MockProblem(404, 'STAGE_NOT_FOUND');
  return stage;
}

/** A chave nova: slug do título (até 24) + `-` + 4 caracteres, nunca uma que já existiu. */
function draftKey(title: string, fallback: string): string {
  const slug =
    title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24)
      .replace(/-+$/, '') || fallback;
  for (;;) {
    draftKeySeq += 1;
    const key = `${slug}-${draftKeySeq.toString(36).padStart(4, '0')}`;
    const live = mockDrafts.some(
      (unit) =>
        unit.unitKey === key ||
        unit.stages.some(
          (stage) => stage.stageKey === key || stage.activities.some((activity) => activity.activityKey === key),
        ),
    );
    if (!live && !usedDraftKeys.has(key)) {
      usedDraftKeys.add(key);
      return key;
    }
  }
}

async function draftBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => null)) as unknown;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new MockProblem(400, 'VALIDATION_FAILED');
  return body as Record<string, unknown>;
}

function draftTitle(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) throw new MockProblem(400, 'VALIDATION_FAILED');
  return value.trim();
}

function draftOrder(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1)
    throw new MockProblem(400, 'VALIDATION_FAILED');
  return value;
}

function draftRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new MockProblem(400, 'VALIDATION_FAILED');
  return value;
}

function draftCompletion(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || value.length > 200) throw new MockProblem(400, 'VALIDATION_FAILED');
  return value.trim() || undefined;
}

function requireOrderFree(order: number, self: string | null) {
  if (mockDrafts.some((unit) => unit.unitKey !== self && unit.order === order)) {
    throw new MockProblem(409, 'UNIT_ORDER_TAKEN');
  }
}

function unitJson(unit: MockDraftUnit) {
  return {
    unitKey: unit.unitKey,
    order: unit.order,
    schemaVersion: 1,
    title: unit.title,
    stages: unit.stages.map((stage) => stage.stageKey),
    usefulExpressions: structuredClone(unit.usefulExpressions),
    badges: structuredClone(unit.badges),
  };
}

function stageView(stage: MockDraftStage): components['schemas']['StageDraft'] {
  return {
    stageKey: stage.stageKey,
    stage: {
      stageKey: stage.stageKey,
      title: stage.title,
      ...(stage.completion ? { completion: stage.completion } : {}),
      activities: stage.activities.map((activity) => activity.activityKey),
    },
    revision: stage.revision,
    updatedBy: stage.updatedBy,
    updatedAt: stage.updatedAt,
    activities: stage.activities.map((activity) => activityView(stage, activity)),
  };
}

function activityView(stage: MockDraftStage, activity: MockDraftActivity): components['schemas']['ActivityDraft'] {
  return {
    activityKey: activity.activityKey,
    type: activity.type,
    activity: structuredClone(activity.json),
    revision: activity.revision,
    updatedBy: activity.updatedBy ?? stage.updatedBy,
    updatedAt: activity.updatedAt ?? stage.updatedAt,
  };
}

function draftProblems(unit: MockDraftUnit): components['schemas']['ContentProblem'][] {
  const problems: components['schemas']['ContentProblem'][] = [];
  if (unit.stages.length === 0) {
    problems.push({
      file: `units/${unit.unitKey}/unit.json`,
      pointer: '/stages',
      key: unit.unitKey,
      rule: 'SCHEMA_VIOLATION',
      message: 'A Unidade precisa de pelo menos um Estágio.',
    });
  }
  // As regras dos Badges (8.7), como o `checkBadges` da API: o Estágio da regra fora de `stages` e
  // mais de um Badge de concluir a Unidade (a pendência em cada `rule` repetida).
  const unitFile = `units/${unit.unitKey}/unit.json`;
  const stageKeys = new Set(unit.stages.map((stage) => stage.stageKey));
  const rules = unit.badges.map((badge) =>
    badge && typeof badge === 'object' ? ((badge as Record<string, unknown>).rule as Record<string, unknown>) : null,
  );
  const badgeKeyAt = (index: number) => {
    const badge = unit.badges[index] as Record<string, unknown> | null;
    return typeof badge?.badgeKey === 'string' ? badge.badgeKey : unit.unitKey;
  };
  rules.forEach((rule, index) => {
    const stageKey = rule && typeof rule === 'object' ? rule.stageKey : undefined;
    if (typeof stageKey === 'string' && !stageKeys.has(stageKey)) {
      problems.push({
        file: unitFile,
        pointer: `/badges/${index}/rule/stageKey`,
        key: stageKey,
        rule: 'BADGE_STAGE_NOT_FOUND',
        message: `O Estágio ${stageKey} da regra do Badge não está em stages da Unidade.`,
      });
    }
  });
  const unitCompleted = rules.flatMap((rule, index) => (rule?.type === 'UNIT_COMPLETED' ? [index] : []));
  if (unitCompleted.length > 1) {
    for (const index of unitCompleted) {
      problems.push({
        file: unitFile,
        pointer: `/badges/${index}/rule`,
        key: badgeKeyAt(index),
        rule: 'DUPLICATE_BADGE_RULE',
        message: `A Unidade tem ${unitCompleted.length} Badges UNIT_COMPLETED; ela concede no máximo um.`,
      });
    }
  }
  problems.push(...unitContentProblems(unit));
  for (const stage of unit.stages) {
    if (stage.activities.length === 0) {
      problems.push({
        file: `units/${unit.unitKey}/stages/${stage.stageKey}.json`,
        pointer: '/activities',
        key: stage.stageKey,
        rule: 'SCHEMA_VIOLATION',
        message: 'O Estágio precisa de pelo menos uma Atividade.',
      });
    }
    // Só duas regras de exemplo: o título e a justificativa de cada item da Escolha.
    stage.activities.forEach((activity, index) => {
      const file = `units/${unit.unitKey}/stages/${stage.stageKey}.json`;
      if (activity.json.title === undefined) {
        problems.push({
          file,
          pointer: `/activities/${index}`,
          key: activity.activityKey,
          rule: 'SCHEMA_VIOLATION',
          message: 'Falta o campo obrigatório "title".',
        });
      }
      const items = activity.type === 'choice' && Array.isArray(activity.json.items) ? activity.json.items : [];
      items.forEach((item, itemIndex) => {
        if (item && typeof item === 'object' && (item as Record<string, unknown>).justification === undefined) {
          problems.push({
            file,
            pointer: `/activities/${index}/items/${itemIndex}/justification`,
            key: activity.activityKey,
            rule: 'SCHEMA_VIOLATION',
            message: `Falta a justificativa do item ${itemIndex + 1}.`,
          });
        }
      });
    });
  }
  return problems;
}

/** Os campos obrigatórios de cada item das listas da Unidade (`$defs` do `unit.schema.json`). */
const MOCK_UNIT_LIST_REQUIRED = {
  usefulExpressions: { key: 'expressionKey', required: ['expressionKey', 'term', 'meaning', 'examples'] },
  badges: { key: 'badgeKey', required: ['badgeKey', 'name', 'mediaKey', 'criteria', 'rule'] },
} as const;

/** Os `type` da regra do Badge (os ramos do `oneOf` de `badgeRule`). */
const MOCK_BADGE_RULE_TYPES = new Set([
  'UNIT_COMPLETED',
  'STAGE_COMPLETED',
  'STAGE_WITHOUT_FIRST_TRY_ERROR',
  'FIRST_TRY_CORRECT_COUNT',
  'SPEECH_ANSWERED_COUNT',
  'EXTRA_HELP_COUNT',
]);

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/**
 * As pendências das Expressões Úteis e dos Badges (8.7) que o mock simula, como o `ContentValidator`
 * da API: campo obrigatório faltando (`SCHEMA_VIOLATION` no item), chave repetida na lista
 * (`DUPLICATE_KEY` em cada uma), regra de tipo desconhecido (`SCHEMA_VIOLATION` na `rule`), arte fora
 * do catálogo (`MEDIA_NOT_FOUND`) ou que não é imagem (`MEDIA_NOT_IMAGE`), e o `[[texto|chave]]` de
 * Atividade com chave fora das Expressões Úteis (`INVALID_MARKUP`, a mensagem do `MarkupChecker`).
 */
function unitContentProblems(unit: MockDraftUnit): components['schemas']['ContentProblem'][] {
  const problems: components['schemas']['ContentProblem'][] = [];
  const file = `units/${unit.unitKey}/unit.json`;
  for (const part of ['usefulExpressions', 'badges'] as const) {
    const { key, required } = MOCK_UNIT_LIST_REQUIRED[part];
    const positions = new Map<string, number[]>();
    unit[part].forEach((item, index) => {
      const entry = asRecord(item);
      const missing = required.filter((name) => entry?.[name] === undefined);
      const itemKey = typeof entry?.[key] === 'string' ? (entry[key] as string) : unit.unitKey;
      if (missing.length) {
        problems.push({
          file,
          pointer: `/${part}/${index}`,
          key: itemKey,
          rule: 'SCHEMA_VIOLATION',
          message: `Falta o campo obrigatório ${missing.map((name) => `"${name}"`).join(', ')}.`,
        });
      }
      if (typeof entry?.[key] === 'string') positions.set(itemKey, [...(positions.get(itemKey) ?? []), index]);
      if (part !== 'badges' || !entry) return;
      const rule = asRecord(entry.rule);
      if (entry.rule !== undefined && (typeof rule?.type !== 'string' || !MOCK_BADGE_RULE_TYPES.has(rule.type))) {
        problems.push({
          file,
          pointer: `/badges/${index}/rule`,
          key: itemKey,
          rule: 'SCHEMA_VIOLATION',
          message: `A regra do Badge tem o tipo desconhecido ${String(rule?.type)}.`,
        });
      }
      if (typeof entry.mediaKey === 'string') {
        const media = unit.catalog[entry.mediaKey];
        if (!media) {
          problems.push({
            file,
            pointer: `/badges/${index}/mediaKey`,
            key: entry.mediaKey,
            rule: 'MEDIA_NOT_FOUND',
            message: `O mediaKey ${entry.mediaKey} não existe em content/media.json.`,
          });
        } else if (media.kind !== 'image') {
          problems.push({
            file,
            pointer: `/badges/${index}/mediaKey`,
            key: entry.mediaKey,
            rule: 'MEDIA_NOT_IMAGE',
            message: 'A arte do Badge precisa ser kind image.',
          });
        }
      }
    });
    for (const [itemKey, indexes] of positions) {
      if (indexes.length < 2) continue;
      for (const index of indexes) {
        problems.push({
          file,
          pointer: `/${part}/${index}/${key}`,
          key: itemKey,
          rule: 'DUPLICATE_KEY',
          message: `O ${key} ${itemKey} se repete na mesma lista; ele precisa ser único.`,
        });
      }
    }
  }
  const expressionKeys = new Set(
    unit.usefulExpressions.flatMap((item) => {
      const key = asRecord(item)?.expressionKey;
      return typeof key === 'string' ? [key] : [];
    }),
  );
  for (const stage of unit.stages) {
    const stageFile = `units/${unit.unitKey}/stages/${stage.stageKey}.json`;
    stage.activities.forEach((activity, index) => {
      const walk = (value: unknown, pointer: string) => {
        if (typeof value === 'string') {
          for (const match of value.matchAll(/\[\[([^|\]]+)\|([^\]]+)\]\]/g)) {
            if (expressionKeys.has(match[2]!)) continue;
            problems.push({
              file: stageFile,
              pointer,
              key: activity.activityKey,
              rule: 'INVALID_MARKUP',
              message: `O expressionKey ${match[2]} de ${match[0]} não existe em usefulExpressions da Unidade.`,
            });
          }
        } else if (Array.isArray(value)) value.forEach((entry, at) => walk(entry, `${pointer}/${at}`));
        else if (value && typeof value === 'object') {
          for (const [name, entry] of Object.entries(value)) walk(entry, `${pointer}/${name}`);
        }
      };
      walk(activity.json, `/activities/${index}`);
    });
  }
  return problems;
}

/** As entradas do catálogo que as Atividades do rascunho usam (o `media` do pacote de publicação). */
function referencedMedia(unit: MockDraftUnit): Record<string, MockMediaEntry> {
  const used = new Set<string>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      for (const [name, entry] of Object.entries(value as Record<string, unknown>)) {
        if (name === 'mediaKey' && typeof entry === 'string') used.add(entry);
        else walk(entry);
      }
    }
  };
  for (const stage of unit.stages) for (const activity of stage.activities) walk(activity.json);
  return Object.fromEntries(
    Object.entries(unit.catalog)
      .filter(([key]) => used.has(key))
      .map(([key, entry]) => [key, structuredClone(entry)]),
  );
}

function draftView(unit: MockDraftUnit): components['schemas']['UnitDraft'] {
  return {
    unitKey: unit.unitKey,
    unit: unitJson(unit),
    revision: unit.revision,
    updatedBy: unit.updatedBy,
    updatedAt: unit.updatedAt,
    stages: unit.stages.map(stageView),
    media: referencedMedia(unit),
    catalog: structuredClone(unit.catalog),
    problems: draftProblems(unit),
    draftToken: mockDraftToken(unit),
  };
}

// Versões do rascunho (8.9), como a API da 8.9a: gerar (a revisão da Unidade e o `draftToken`,
// `409 DRAFT_CONFLICT`; pendência, `422 DRAFT_HAS_PROBLEMS` com a lista; o mesmo conteúdo, `200` com
// `created: false`), listar, aprovar (só a conta com `contentApprover`, senão `403
// CONTENT_APPROVER_REQUIRED`) e publicar em homologação (só aprovada, `409 VERSION_NOT_APPROVED`).

/** Um hash de 64 dígitos hexadecimais do texto (não é sha256: só estável e espalhado, para o mock). */
function mockHash(text: string): string {
  let out = '';
  for (let seed = 0; seed < 8; seed += 1) {
    let hash = (0x811c9dc5 ^ (seed * 0x9e3779b1)) >>> 0;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    out += hash.toString(16).padStart(8, '0');
  }
  return out;
}

/** O pacote do rascunho como a publicação o monta (Unidade, Estágios com as Atividades, mídia). */
function mockDraftBundle(unit: MockDraftUnit) {
  return {
    unit: unitJson(unit),
    stages: unit.stages.map((stage) => ({
      stageKey: stage.stageKey,
      title: stage.title,
      ...(stage.completion ? { completion: stage.completion } : {}),
      activities: stage.activities.map((activity) => activity.json),
    })),
    media: referencedMedia(unit),
  };
}

/** O token do rascunho inteiro: muda quando qualquer parte é gravada, criada ou removida. */
function mockDraftToken(unit: MockDraftUnit): string {
  const parts = {
    unit: unit.revision,
    stages: unit.stages.map((stage) => [
      stage.stageKey,
      stage.revision,
      stage.activities.map((activity) => [activity.activityKey, activity.revision]),
    ]),
    bundle: mockDraftBundle(unit),
  };
  return `draft-${mockHash(JSON.stringify(parts)).slice(0, 24)}`;
}

/** As versões da Unidade do caminho, da mais recente para a mais antiga. */
function mockVersionsOf(unitKey: string): MockUnitVersion[] {
  return mockUnitVersions.filter((version) => version.unitKey === unitKey);
}

function mockVersionEntry(version: MockUnitVersion): components['schemas']['UnitVersionEntry'] {
  return {
    versionId: version.versionId,
    createdAt: version.createdAt,
    // Sem autor (job do repositório) ou sem aprovação, o campo fica de fora.
    ...(version.createdBy ? { createdBy: { ...version.createdBy } } : {}),
    ...(version.approval ? { approval: structuredClone(version.approval) } : {}),
    published: isPublishedVersion(version),
  };
}

/** A versão do caminho (`.../versions/{versionId}/...`) na Unidade; de outra Unidade ou inexistente, 404. */
function mockVersionOf(request: Request, unit: MockDraftUnit): MockUnitVersion {
  const versionId = draftSegment(request, 'versions');
  const version = mockVersionsOf(unit.unitKey).find((entry) => entry.versionId === versionId);
  if (!version) throw new MockProblem(404, 'UNIT_VERSION_NOT_FOUND');
  return version;
}

/** O Aprovador de conteúdo da sessão (8.9): a equipe do rascunho, e 403 sem a marca. */
function draftsApprover(request: Request): MockStaffAccount {
  const account = mockStaffOf(request);
  if (draftsDisabled) throw new MockProblem(404, 'DRAFTS_DISABLED');
  if (!account.staff.contentApprover) throw new MockProblem(403, 'CONTENT_APPROVER_REQUIRED');
  return account;
}

function mockListDraftVersions(request: Request) {
  draftsStaff(request);
  const unit = draftUnitOf(request);
  return { data: mockVersionsOf(unit.unitKey).map(mockVersionEntry) };
}

async function mockGenerateDraftVersion(request: Request) {
  const account = mockStaffOf(request);
  if (draftsDisabled) throw new MockProblem(404, 'DRAFTS_DISABLED');
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  if (
    Object.keys(body).some((key) => key !== 'draftRevision' && key !== 'draftToken') ||
    typeof body.draftToken !== 'string'
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const revision = draftRevision(body.draftRevision);
  if (revision !== unit.revision || body.draftToken !== mockDraftToken(unit)) {
    throw new MockProblem(409, 'DRAFT_CONFLICT');
  }
  const problems = draftProblems(unit);
  if (problems.length > 0) throw new MockProblem(422, 'DRAFT_HAS_PROBLEMS', problems);
  const versionId = `sha256:${mockHash(JSON.stringify(mockDraftBundle(unit)))}`;
  if (mockVersionsOf(unit.unitKey).some((version) => version.versionId === versionId)) {
    return new MockStatus({ data: { versionId, created: false } }, 200);
  }
  const createdAt = new Date().toISOString();
  mockUnitVersions = [
    {
      versionId,
      unitKey: unit.unitKey,
      createdAt,
      createdBy: { id: account.id, name: account.staff.name ?? null },
      approval: null,
      preview: { ...previewVersion(versionId, createdAt, false, 'Say thanks'), unitKey: unit.unitKey },
    },
    ...mockUnitVersions,
  ];
  return new MockStatus({ data: { versionId, created: true } }, 201);
}

function mockApproveDraftVersion(request: Request) {
  const account = draftsApprover(request);
  const unit = draftUnitOf(request);
  const version = mockVersionOf(request, unit);
  // Append-only: já aprovada, a aprovação existente.
  version.approval ??= {
    approvedBy: { id: account.id, name: account.staff.name ?? null },
    approvedAt: new Date().toISOString(),
  };
  return { data: structuredClone(version.approval) };
}

/** Resposta forçada de publicar (testes da 8.9): o `code` do erro (o 422 do App mínimo, por exemplo). */
let forcedPublish: { status: number; code: string } | null = null;

/** Faz `POST .../versions/{versionId}/publish` responder o erro (testes); `null` volta ao normal. */
export function forceMockPublish(problem: { status: number; code: string } | null) {
  forcedPublish = problem;
}

function mockPublishDraftVersion(request: Request): undefined {
  draftsApprover(request);
  const unit = draftUnitOf(request);
  const version = mockVersionOf(request, unit);
  if (!version.approval) throw new MockProblem(409, 'VERSION_NOT_APPROVED');
  if (forcedPublish) throw new MockProblem(forcedPublish.status, forcedPublish.code);
  mockPublishedVersions = new Map(mockPublishedVersions).set(unit.unitKey, version.versionId);
  return undefined;
}

/** O id da versão publicada da Unidade no mock (testes da 8.9). */
export function mockPublishedVersion(unitKey: string): string | undefined {
  return mockPublishedVersions.get(unitKey);
}

/** Aprova a versão por fora, com outra conta (testes da 8.9). */
export function approveMockVersion(versionId: string, name = 'Outra pessoa') {
  const version = mockUnitVersions.find((entry) => entry.versionId === versionId);
  if (version) {
    version.approval ??= { approvedBy: { id: '656e0000000000000000ffff', name }, approvedAt: MOCK_DRAFT_AT };
  }
}

// Prévia do rascunho (8.8): o rascunho do mock na forma da prévia, como a API da 8.8a. As pendências
// são as do `draftProblems` (a Atividade pelo `/activities/<i>` do arquivo do Estágio; o resto vai a
// `unitProblems`) e, como o schema da API faria, a Atividade de exemplo só com chave, Tipo e título (o
// Diálogo e os Cartões da unit-1 do mock) tem a pendência dos campos que faltam. A Tentativa confere
// as duas revisões (`409 DRAFT_CONFLICT`), a pendência (`422 PREVIEW_ACTIVITY_HAS_PROBLEMS`) e corrige
// pelo `gradePreview`, sem gravar nada.
const STUB_KEYS = new Set(['activityKey', 'type', 'title']);

function previewDraftProblems(unit: MockDraftUnit) {
  const all = draftProblems(unit);
  const byActivity = new Map<string, components['schemas']['PreviewDraftProblem'][]>();
  const unitProblems: components['schemas']['PreviewDraftProblem'][] = [];
  for (const problem of all) {
    const match = /^\/activities\/(\d+)(?=\/|$)/.exec(problem.pointer);
    const stage = unit.stages.find((entry) => problem.file.endsWith(`/stages/${entry.stageKey}.json`));
    const activity = match && stage ? stage.activities[Number(match[1])] : undefined;
    if (!activity) {
      unitProblems.push(problem);
      continue;
    }
    byActivity.set(activity.activityKey, [...(byActivity.get(activity.activityKey) ?? []), problem]);
  }
  // A Atividade só com chave, Tipo e título espelha a pendência `SCHEMA_VIOLATION` de campo
  // obrigatório que o schema da API dá (`ContentValidator.addSchema`, lida pelo `DraftPreviews.java` da
  // 8.8a, fluveny-api@10fb787): `file` é o arquivo do Estágio (`units/<unitKey>/stages/<stageKey>.json`)
  // e o `pointer`, `/activities/<i>` relativo a ele; o `DraftPreviews` a põe nos `problems` da Atividade.
  for (const stage of unit.stages) {
    stage.activities.forEach((activity, index) => {
      if (!Object.keys(activity.json).every((key) => STUB_KEYS.has(key))) return;
      byActivity.set(activity.activityKey, [
        ...(byActivity.get(activity.activityKey) ?? []),
        {
          file: `units/${unit.unitKey}/stages/${stage.stageKey}.json`,
          pointer: `/activities/${index}`,
          key: activity.activityKey,
          rule: 'SCHEMA_VIOLATION',
          message: 'Faltam os campos obrigatórios da Atividade.',
        },
      ]);
    });
  }
  return { byActivity, unitProblems };
}

function mockPreviewDraft(unit: MockDraftUnit): components['schemas']['PreviewDraft'] {
  const { byActivity, unitProblems } = previewDraftProblems(unit);
  const times = [
    unit.updatedAt,
    ...unit.stages.flatMap((stage) => [
      stage.updatedAt,
      ...stage.activities.map((activity) => activity.updatedAt ?? stage.updatedAt),
    ]),
  ].sort();
  const updatedAt = times.at(-1) ?? unit.updatedAt;
  const media = Object.fromEntries(
    Object.entries(referencedMedia(unit)).flatMap(([key, entry]) =>
      entry.source === 'remote' && entry.url ? [[key, { url: entry.url }]] : [],
    ),
  );
  return {
    versionId: null,
    unitKey: unit.unitKey,
    order: unit.order,
    title: unit.title,
    createdAt: updatedAt,
    updatedAt,
    published: false,
    draftRevision: unit.revision,
    media,
    unitProblems,
    usefulExpressions: structuredClone(
      unit.usefulExpressions,
    ) as components['schemas']['PreviewDraft']['usefulExpressions'],
    stages: unit.stages.map((stage) => ({
      stageKey: stage.stageKey,
      title: stage.title,
      ...(stage.completion ? { completion: stage.completion } : {}),
      activities: stage.activities.map((activity) => ({
        ...structuredClone(activity.json),
        draftRevision: activity.revision,
        problems: byActivity.get(activity.activityKey) ?? [],
      })),
    })),
  };
}

async function mockPreviewDraftAttempt(request: Request): Promise<{ data: AttemptResult }> {
  draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = (await request.json().catch(() => null)) as PreviewAttemptBody | null;
  if (!body || typeof body.draftRevision !== 'number' || typeof body.activityRevision !== 'number') {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (body.draftRevision !== unit.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  const activity = unit.stages
    .flatMap((stage) => stage.activities)
    .find((entry) => entry.activityKey === body.activityKey);
  if (!activity) throw new MockProblem(404, 'NOT_FOUND');
  if (body.activityRevision !== activity.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  if (previewDraftProblems(unit).byActivity.has(activity.activityKey)) {
    throw new MockProblem(422, 'PREVIEW_ACTIVITY_HAS_PROBLEMS');
  }
  return { data: gradePreview(activity.json as unknown as FullActivity, body) };
}

/** Põe uma entrada no catálogo do rascunho por fora (a imagem remota da prévia do rascunho, 8.8). */
export function addMockDraftMedia(unitKey: string, mediaKey: string, entry: MockMediaEntry) {
  const unit = mockDrafts.find((item) => item.unitKey === unitKey);
  if (unit) unit.catalog[mediaKey] = structuredClone(entry);
}

function mockDraftList(request: Request) {
  draftsStaff(request);
  const units = [...mockDrafts].sort((a, b) => a.order - b.order || a.unitKey.localeCompare(b.unitKey));
  return {
    data: units.map((unit) => ({
      unitKey: unit.unitKey,
      unit: unitJson(unit),
      revision: unit.revision,
      updatedBy: unit.updatedBy,
      updatedAt: unit.updatedAt,
    })),
  };
}

async function mockCreateDraft(request: Request) {
  const author = draftsStaff(request);
  const body = await draftBody(request);
  const title = draftTitle(body.title);
  const order = draftOrder(body.order);
  requireOrderFree(order, null);
  const unit: MockDraftUnit = {
    unitKey: draftKey(title, 'unit'),
    order,
    title,
    revision: 1,
    updatedBy: author,
    updatedAt: new Date().toISOString(),
    stages: [],
    catalog: {},
    usefulExpressions: [],
    badges: [],
  };
  mockDrafts.push(unit);
  return { data: draftView(unit) };
}

async function mockSaveDraftUnit(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  const title = draftTitle(body.title);
  const order = draftOrder(body.order);
  if (draftRevision(body.revision) !== unit.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  requireOrderFree(order, unit.unitKey);
  Object.assign(unit, { title, order, revision: unit.revision + 1, updatedBy: author });
  unit.updatedAt = new Date().toISOString();
  return { data: draftView(unit) };
}

async function mockReorderDraftStages(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  if (draftRevision(body.revision) !== unit.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  const wanted = Array.isArray(body.stages) ? body.stages : [];
  const current = unit.stages.map((stage) => stage.stageKey);
  if (
    wanted.length !== current.length ||
    wanted.some((key) => typeof key !== 'string') ||
    [...wanted].sort().join('\n') !== [...current].sort().join('\n')
  ) {
    throw new MockProblem(422, 'STAGE_ORDER_MISMATCH');
  }
  unit.stages = (wanted as string[]).map((key) => unit.stages.find((stage) => stage.stageKey === key)!);
  Object.assign(unit, { revision: unit.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return { data: draftView(unit) };
}

function stageSaved(unit: MockDraftUnit, stage: MockDraftStage) {
  return { data: { stage: stageView(stage), unitRevision: unit.revision, problems: draftProblems(unit) } };
}

async function mockCreateDraftStage(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  const title = draftTitle(body.title);
  const completion = draftCompletion(body.completion);
  const now = new Date().toISOString();
  const stage: MockDraftStage = {
    stageKey: draftKey(title, 'stage'),
    title,
    ...(completion ? { completion } : {}),
    revision: 1,
    updatedBy: author,
    updatedAt: now,
    activities: [],
  };
  unit.stages.push(stage);
  Object.assign(unit, { revision: unit.revision + 1, updatedBy: author, updatedAt: now });
  return stageSaved(unit, stage);
}

async function mockSaveDraftStage(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const stage = draftStageOf(request, unit);
  const body = await draftBody(request);
  const title = draftTitle(body.title);
  const completion = draftCompletion(body.completion);
  if (draftRevision(body.revision) !== stage.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  stage.title = title;
  // Como a API (0b30734): `completion` ausente mantém a frase; vazia a tira.
  if (completion) stage.completion = completion;
  else if (body.completion !== undefined && body.completion !== null) delete stage.completion;
  Object.assign(stage, { revision: stage.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return stageSaved(unit, stage);
}

function mockRemoveDraftStage(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const stage = draftStageOf(request, unit);
  const raw = new URL(request.url, 'http://mock').searchParams.get('revision');
  const revision = Number(raw);
  if (raw === null || raw.trim() === '' || !Number.isInteger(revision)) throw new MockProblem(400, 'VALIDATION_FAILED');
  if (revision !== stage.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  unit.stages = unit.stages.filter((entry) => entry !== stage);
  Object.assign(unit, { revision: unit.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return {
    data: { removedActivities: stage.activities.length, unitRevision: unit.revision, problems: draftProblems(unit) },
  };
}

/** Se a API aceitaria criar o Tipo: do `/meta`, com `sinceAppVersion` até o `minAppVersion`, sem `:`. */
function mockCreatableType(type: string): boolean {
  if (type.includes(':')) return false;
  const support = MOCK_META.activityTypes.find((entry) => entry.type === type);
  return support !== undefined && isAtMost(support.sinceAppVersion, MOCK_META.minAppVersion);
}

async function mockCreateDraftActivity(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  const stage = draftStageOf(request, unit);
  if (typeof body.type !== 'string' || !body.type) throw new MockProblem(400, 'VALIDATION_FAILED');
  if (!mockCreatableType(body.type)) throw new MockProblem(422, 'UNSUPPORTED_ACTIVITY_TYPE');
  const activityKey = draftKey(body.type, 'activity');
  const activity: MockDraftActivity = {
    activityKey,
    type: body.type,
    json: { activityKey, type: body.type },
    revision: 1,
  };
  stage.activities.push(activity);
  Object.assign(stage, { revision: stage.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return {
    data: { activity: activityView(stage, activity), stageRevision: stage.revision, problems: draftProblems(unit) },
  };
}

async function mockReorderDraftActivities(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const stage = draftStageOf(request, unit);
  const body = await draftBody(request);
  if (!Array.isArray(body.activities)) throw new MockProblem(400, 'VALIDATION_FAILED');
  if (draftRevision(body.revision) !== stage.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  const wanted = body.activities as unknown[];
  const current = stage.activities.map((activity) => activity.activityKey);
  if (
    wanted.length !== current.length ||
    wanted.some((key) => typeof key !== 'string') ||
    [...(wanted as string[])].sort().join('\n') !== [...current].sort().join('\n')
  ) {
    throw new MockProblem(422, 'ACTIVITY_ORDER_MISMATCH');
  }
  stage.activities = (wanted as string[]).map((key) => stage.activities.find((entry) => entry.activityKey === key)!);
  Object.assign(stage, { revision: stage.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return stageSaved(unit, stage);
}

function mockRemoveDraftActivity(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const stage = draftStageOf(request, unit);
  const raw = new URL(request.url, 'http://mock').searchParams.get('revision');
  const revision = Number(raw);
  if (raw === null || raw.trim() === '' || !Number.isInteger(revision)) throw new MockProblem(400, 'VALIDATION_FAILED');
  const activityKey = draftSegment(request, 'activities');
  const activity = stage.activities.find((entry) => entry.activityKey === activityKey);
  if (!activity) throw new MockProblem(404, 'ACTIVITY_NOT_FOUND');
  if (revision !== activity.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  stage.activities = stage.activities.filter((entry) => entry !== activity);
  Object.assign(stage, { revision: stage.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return { data: { stageRevision: stage.revision, problems: draftProblems(unit) } };
}

/** Todas as chaves do rascunho: Unidade, Estágios, Atividades e todo valor de propriedade `…Key` dentro delas. */
function draftKeysInUse(): Set<string> {
  const keys = new Set<string>(usedDraftKeys);
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      for (const [name, entry] of Object.entries(value as Record<string, unknown>)) {
        if (name.endsWith('Key') && typeof entry === 'string') keys.add(entry);
        else walk(entry);
      }
    }
  };
  for (const unit of mockDrafts) {
    keys.add(unit.unitKey);
    for (const mediaKey of Object.keys(unit.catalog)) keys.add(mediaKey);
    walk(unit.usefulExpressions);
    walk(unit.badges);
    for (const stage of unit.stages) {
      keys.add(stage.stageKey);
      for (const activity of stage.activities) walk(activity.json);
    }
  }
  return keys;
}

async function mockSaveDraftActivity(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  const revision = draftRevision(body.revision);
  const json = body.activity;
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new MockProblem(400, 'VALIDATION_FAILED');
  const activityKey = draftSegment(request, 'activities');
  const activity = unit.stages.flatMap((stage) => stage.activities).find((entry) => entry.activityKey === activityKey);
  if (!activity) throw new MockProblem(404, 'ACTIVITY_NOT_FOUND');
  const next = json as Record<string, unknown>;
  if (next.activityKey !== activityKey) throw new MockProblem(422, 'ACTIVITY_KEY_MISMATCH');
  if (next.type !== activity.type) throw new MockProblem(422, 'ACTIVITY_TYPE_CHANGED');
  if (revision !== activity.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  Object.assign(activity, {
    json: structuredClone(next),
    revision: activity.revision + 1,
    updatedBy: author,
    updatedAt: new Date().toISOString(),
  });
  const stage = unit.stages.find((entry) => entry.activities.includes(activity))!;
  return { data: { activity: activityView(stage, activity), problems: draftProblems(unit) } };
}

/**
 * `PUT .../drafts/{unitKey}/unit-content` (8.7): `{revision, usefulExpressions, badges}`, as duas listas
 * obrigatórias (sem uma, ou que não é lista, `400`); revisão velha, `409 DRAFT_CONFLICT`. Grava as duas
 * listas inteiras, sobe a revisão da Unidade e responde `{unit, problems}`.
 */
async function mockSaveDraftUnitContent(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  const body = await draftBody(request);
  const revision = draftRevision(body.revision);
  if (!Array.isArray(body.usefulExpressions) || !Array.isArray(body.badges)) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  if (revision !== unit.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  Object.assign(unit, {
    usefulExpressions: structuredClone(body.usefulExpressions),
    badges: structuredClone(body.badges),
    revision: unit.revision + 1,
    updatedBy: author,
    updatedAt: new Date().toISOString(),
  });
  return {
    data: {
      unit: {
        unitKey: unit.unitKey,
        unit: unitJson(unit),
        revision: unit.revision,
        updatedBy: unit.updatedBy,
        updatedAt: unit.updatedAt,
      },
      problems: draftProblems(unit),
    },
  };
}

/** Troca as Expressões Úteis e os Badges gravados da Unidade, sem subir a revisão (testes da 8.7b). */
export function seedMockDraftUnitContent(
  unitKey: string,
  content: { usefulExpressions?: readonly unknown[]; badges?: readonly unknown[] },
) {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  if (!unit) return;
  if (content.usefulExpressions) unit.usefulExpressions = structuredClone([...content.usefulExpressions]);
  if (content.badges) unit.badges = structuredClone([...content.badges]);
}

/** O que a unit-1 do mock tem gravado em Expressões Úteis e Badges (testes da 8.7b). */
export function mockDraftUnitContent(unitKey: string): { usefulExpressions: unknown[]; badges: unknown[] } | undefined {
  const unit = mockDrafts.find((entry) => entry.unitKey === unitKey);
  return unit
    ? { usefulExpressions: structuredClone(unit.usefulExpressions), badges: structuredClone(unit.badges) }
    : undefined;
}

/** O destino das imagens do mock (8.6): `null` grava; o código força o 503 (`forceMockMediaStorage`). */
let mediaStorageFailure: 'MEDIA_STORAGE_DISABLED' | 'MEDIA_STORAGE_UNAVAILABLE' | null = null;

/** Força o `503` do envio de imagem: sem bucket (`MEDIA_STORAGE_DISABLED`) ou bucket fora (`…_UNAVAILABLE`). */
export function forceMockMediaStorage(code: 'MEDIA_STORAGE_DISABLED' | 'MEDIA_STORAGE_UNAVAILABLE' | null) {
  mediaStorageFailure = code;
}

/** O maior arquivo do envio: 1 MiB. */
const MOCK_IMAGE_MAX = 1024 * 1024;

/** Os bytes em base64, sem `Buffer` (o mock também roda no navegador). */
function base64Of(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * `POST .../drafts/{unitKey}/media` (8.6), em `multipart`: as regras da API (PNG ou JPEG pela
 * assinatura, até 1 MiB, lados de 64 a 2048 px pelo cabeçalho do PNG; `alt` de 1 a 200; `prefix`
 * em kebab-case; a revisão da Unidade). Grava no catálogo do rascunho com a URL `data:` do próprio
 * arquivo, sobe a revisão da Unidade e responde `201 {mediaKey, catalog, unitRevision, problems}`.
 */
async function mockUploadDraftImage(request: Request) {
  const author = draftsStaff(request);
  const unit = draftUnitOf(request);
  if (mediaStorageFailure) throw new MockProblem(503, mediaStorageFailure);
  // O `FormData` do React Native não tipa o `get`; o do `Request` (Node e navegador) o tem.
  const form = (await request.formData().catch(() => null)) as unknown as { get(name: string): unknown } | null;
  const file = form?.get('file');
  const alt = form?.get('alt');
  const prefix = form?.get('prefix') ?? null;
  const revision = Number(form?.get('revision'));
  const altLength = typeof alt === 'string' ? [...alt.trim()].length : 0;
  if (
    !(file instanceof Blob) ||
    altLength < 1 ||
    altLength > 200 ||
    !Number.isInteger(revision) ||
    (prefix !== null && (typeof prefix !== 'string' || prefix.length > 24 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(prefix)))
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte);
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) throw new MockProblem(422, 'MEDIA_TYPE_UNSUPPORTED');
  if (bytes.length > MOCK_IMAGE_MAX) throw new MockProblem(422, 'MEDIA_TOO_LARGE');
  if (png) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const [width, height] = bytes.length >= 24 ? [view.getUint32(16), view.getUint32(20)] : [0, 0];
    if ([width, height].some((side) => side < 64 || side > 2048)) throw new MockProblem(422, 'MEDIA_DIMENSIONS');
  }
  if (revision !== unit.revision) throw new MockProblem(409, 'DRAFT_CONFLICT');
  const taken = draftKeysInUse();
  let mediaKey = '';
  while (!mediaKey || taken.has(mediaKey)) {
    draftKeySeq += 1;
    mediaKey = `${prefix ?? 'image'}-${draftKeySeq.toString(36).padStart(4, '0')}`;
  }
  usedDraftKeys.add(mediaKey);
  unit.catalog[mediaKey] = {
    kind: 'image',
    source: 'remote',
    url: `data:${png ? 'image/png' : 'image/jpeg'};base64,${base64Of(bytes)}`,
    alt: (alt as string).trim(),
  };
  Object.assign(unit, { revision: unit.revision + 1, updatedBy: author, updatedAt: new Date().toISOString() });
  return {
    data: {
      mediaKey,
      catalog: structuredClone(unit.catalog),
      unitRevision: unit.revision,
      problems: draftProblems(unit),
    },
  };
}

async function mockNewDraftKeys(request: Request) {
  draftsStaff(request);
  // Chave fora do formato, como na API: 400 INVALID_ID antes de procurar a Unidade.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(draftSegment(request, 'drafts'))) throw new MockProblem(400, 'INVALID_ID');
  draftUnitOf(request);
  const body = await draftBody(request);
  const prefix = body.prefix;
  const count = body.count ?? 1;
  const avoid = body.avoid ?? [];
  if (
    typeof prefix !== 'string' ||
    prefix.length > 24 ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(prefix) ||
    typeof count !== 'number' ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 10 ||
    !Array.isArray(avoid) ||
    avoid.length > 200 ||
    avoid.some((key) => typeof key !== 'string')
  ) {
    throw new MockProblem(400, 'VALIDATION_FAILED');
  }
  const taken = draftKeysInUse();
  for (const key of avoid as string[]) taken.add(key);
  const keys: string[] = [];
  const queued = queuedDraftKeys.get(prefix) ?? [];
  while (keys.length < count && queued.length > 0) {
    const key = queued.shift()!;
    if (taken.has(key)) continue;
    taken.add(key);
    usedDraftKeys.add(key);
    keys.push(key);
  }
  while (keys.length < count) {
    draftKeySeq += 1;
    const key = `${prefix}-${draftKeySeq.toString(36).padStart(4, '0')}`;
    if (!taken.has(key)) {
      taken.add(key);
      keys.push(key);
    }
  }
  return { data: { key: keys[0]!, keys } };
}

/**
 * O `/meta` do mock: a versão mínima e os Tipos como na API (`LearningActivityTypes`),
 * com as variantes (`choice:truefalse`…), que o Painel não oferece na criação.
 * O `minAppVersion` também liga o guard de versão do App com o mock: precisa
 * ficar ≤ a versão do App (`package.json`), senão o mock abre na tela "Atualize".
 */
export const MOCK_META: components['schemas']['Meta'] = {
  minAppVersion: '0.3.0',
  activityTypes: [
    ...['choice', 'dialogue', 'cards', 'expression', 'speech', 'match', 'gaps', 'free', 'grammar'].map((type) => ({
      type,
      sinceAppVersion: '0.1.0',
    })),
    { type: 'choice:truefalse', sinceAppVersion: '0.2.0' },
    { type: 'choice:guesswho', sinceAppVersion: '0.2.0' },
    ...['avatar', 'reading', 'swipe', 'build'].map((type) => ({ type, sinceAppVersion: '0.3.0' })),
    { type: 'speech:personalized', sinceAppVersion: '0.3.0' },
    { type: 'gaps:profile', sinceAppVersion: '0.3.0' },
    { type: 'choice:personalized', sinceAppVersion: '0.3.0' },
    { type: 'venn', sinceAppVersion: '0.3.0' },
    // A imagem enviada pelo Painel (8.6): a publicação a recusa abaixo do App 0.4.0.
    { type: 'media:remote', sinceAppVersion: '0.4.0' },
  ],
};

export const mockRoutes: MockRoutes = {
  '/api/v1/meta': {
    get: () => ({ data: MOCK_META }),
  },
  '/api/v1/units': {
    get: () => ({ data: [unit1, unit2] }),
  },
  '/api/v1/units/{unitKey}': {
    get: () => ({
      data: {
        ...unit1,
        stages: [
          { stageKey: 'stage-1', title: STAGE_1_TITLE, activityCount: stage1Activities.length },
          {
            stageKey: CHOICE_VARIANTS_STAGE_KEY,
            title: CHOICE_VARIANTS_TITLE,
            activityCount: choiceVariantActivities.length,
          },
        ],
        usefulExpressions,
      },
    }),
  },
  '/api/v1/units/{unitKey}/stages/{stageKey}': {
    get: (request) =>
      new URL(request.url, 'http://mock').pathname.endsWith(`/stages/${CHOICE_VARIANTS_STAGE_KEY}`)
        ? {
            data: {
              versionId: VERSION_ID,
              stageKey: CHOICE_VARIANTS_STAGE_KEY,
              title: CHOICE_VARIANTS_TITLE,
              completion: STAGE_COMPLETION,
              activities: choiceVariantActivities,
              media: CHOICE_VARIANTS_MEDIA,
            },
          }
        : {
            data: {
              versionId: VERSION_ID,
              stageKey: 'stage-1',
              title: STAGE_1_TITLE,
              completion: STAGE_COMPLETION,
              activities: stage1Activities,
              media: {},
            },
          },
  },
  '/api/v1/visitor/attempts': {
    post: (request) => gradeAttempt(request, false),
  },
  '/api/v1/visitor/attempts/reveal': {
    post: (request) => gradeAttempt(request, true),
  },
  '/api/v1/visitor/completions': {
    post: (request) => complete(request),
  },
  '/api/v1/visitor/events': {
    post: (request) => recordEvent(request),
  },
  '/api/v1/auth/signup': {
    post: (request) => mockSignup(request),
  },
  '/api/v1/students/me': {
    get: (request) => ({ data: mockStudentOf(request) }),
    patch: (request) => mockUpdateProfile(request),
  },
  '/api/v1/students/me/attempts': {
    post: (request) => gradeAttempt(request, false, 'student'),
  },
  '/api/v1/students/me/attempts/reveal': {
    post: (request) => gradeAttempt(request, true, 'student'),
  },
  '/api/v1/students/me/completions': {
    post: (request) => complete(request, 'student'),
  },
  '/api/v1/students/me/events': {
    post: (request) => recordStudentEvent(request),
  },
  '/api/v1/students/me/progress': {
    get: (request) => studentProgress(request),
  },
  '/api/v1/students/me/units/{unitKey}/stages/{stageKey}/summary': {
    get: (request) => studentStageSummary(request),
  },
  '/api/v1/students/me/dashboard': {
    get: (request) => studentDashboard(request),
  },
  '/api/v1/students/me/units/{unitKey}/summary': {
    get: (request) => studentUnitSummary(request),
  },
  '/api/v1/students/me/badges': {
    get: (request) => studentBadgeList(request),
  },
  '/api/v1/students/me/survey': {
    get: (request) => mockSurveyStatus(request),
    post: (request) => mockAnswerSurvey(request),
  },
  '/api/v1/students/me/email-confirmation': {
    post: (request) => mockResendConfirmation(request),
  },
  '/api/v1/students/me/password': {
    post: (request) => mockChangePassword(request),
  },
  '/api/v1/students/me/deletion': {
    post: (request) => mockDeleteAccount(request),
  },
  '/api/v1/students/me/email': {
    post: (request) => mockRequestEmailChange(request),
  },
  '/api/v1/account/email-change/confirm': {
    post: (request) => mockConfirmEmailChange(request),
  },
  '/api/v1/students/me/dialogue-answers': {
    put: (request) => mockSaveDialogueAnswers(request),
  },
  '/api/v1/students/me/avatar-choices': {
    put: (request) => mockSaveAvatarChoices(request),
  },
  '/api/v1/students/me/swipe-choices': {
    put: (request) => mockSaveSwipeChoices(request),
  },
  '/api/v1/account/email-confirmation': {
    post: (request) => mockConfirmEmail(request),
  },
  '/api/v1/auth/login': {
    post: (request) => mockLogin(request),
  },
  '/api/v1/auth/logout': {
    post: (request) => mockLogout(request),
  },
  '/api/v1/auth/staff/login': {
    post: (request) => mockStaffLogin(request),
  },
  '/api/v1/staff/me': {
    get: (request) => mockStaffMe(request),
  },
  '/api/v1/admin/preview/units': {
    get: mockPreviewUnits,
  },
  '/api/v1/admin/preview/versions/{versionId}': {
    get: (request) => ({ data: mockPreviewVersionOf(request) }),
  },
  '/api/v1/admin/preview/versions/{versionId}/attempts': {
    post: mockPreviewAttempt,
  },
  // A prévia do rascunho (8.8).
  '/api/v1/admin/preview/drafts/{unitKey}': {
    get: (request) => {
      draftsStaff(request);
      return { data: mockPreviewDraft(draftUnitOf(request)) };
    },
  },
  '/api/v1/admin/preview/drafts/{unitKey}/attempts': {
    post: mockPreviewDraftAttempt,
  },
  '/api/v1/team/accounts': {
    get: (request) => {
      mockAdminOf(request);
      return { data: mockTeamAccounts() };
    },
    post: (request) => mockCreateTeamAccount(request),
  },
  '/api/v1/team/accounts/{id}/deactivate': {
    post: (request) => mockDeactivateTeamAccount(request),
  },
  '/api/v1/team/accounts/{id}/reactivate': {
    post: (request) => mockReactivateTeamAccount(request),
  },
  '/api/v1/team/accounts/{id}/content-approver': {
    put: mockSetContentApprover,
  },
  '/api/v1/metrics/usage': {
    get: (request) => ({ data: mockUsage(mockUsagePeriod(request)) }),
  },
  '/api/v1/metrics/content': {
    get: mockContentIndicators,
  },
  '/api/v1/metrics/usage/export': {
    get: (request) => {
      const period = mockUsagePeriod(request);
      return new MockText(mockUsageCsv(mockUsage(period)), {
        'Content-Type': 'text/csv;charset=UTF-8',
        'Content-Disposition': `attachment; filename="indicadores-de-uso-${period.from}-a-${period.to}.csv"`,
      });
    },
  },
  '/api/v1/auth/password-recovery': {
    post: (request) => mockRequestPasswordRecovery(request),
  },
  '/api/v1/auth/password-reset': {
    post: (request) => mockResetPassword(request),
  },
  '/api/v1/auth/password-setup': {
    post: (request) => mockSetUpPassword(request),
  },
  '/api/v1/admin/content/drafts': {
    get: mockDraftList,
    post: mockCreateDraft,
  },
  '/api/v1/admin/content/drafts/{unitKey}': {
    get: (request) => {
      draftsStaff(request);
      return { data: draftView(draftUnitOf(request)) };
    },
  },
  '/api/v1/admin/content/drafts/{unitKey}/unit': {
    put: mockSaveDraftUnit,
  },
  '/api/v1/admin/content/drafts/{unitKey}/stage-order': {
    put: mockReorderDraftStages,
  },
  '/api/v1/admin/content/drafts/{unitKey}/stages': {
    post: mockCreateDraftStage,
  },
  '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}': {
    put: mockSaveDraftStage,
    delete: mockRemoveDraftStage,
  },
  '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activities': {
    post: mockCreateDraftActivity,
  },
  '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activities/{activityKey}': {
    delete: mockRemoveDraftActivity,
  },
  '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activity-order': {
    put: mockReorderDraftActivities,
  },
  // A gravação da Atividade pelo formulário (8.4).
  '/api/v1/admin/content/drafts/{unitKey}/activities/{activityKey}': {
    put: mockSaveDraftActivity,
  },
  '/api/v1/admin/content/drafts/{unitKey}/keys': {
    post: mockNewDraftKeys,
  },
  '/api/v1/admin/content/drafts/{unitKey}/media': {
    post: mockUploadDraftImage,
  },
  // As Expressões Úteis e os Badges da Unidade (8.7).
  '/api/v1/admin/content/drafts/{unitKey}/unit-content': {
    put: mockSaveDraftUnitContent,
  },
  // As versões do rascunho (8.9).
  '/api/v1/admin/content/drafts/{unitKey}/versions': {
    get: mockListDraftVersions,
    post: mockGenerateDraftVersion,
  },
  '/api/v1/admin/content/drafts/{unitKey}/versions/{versionId}/approve': {
    post: mockApproveDraftVersion,
  },
  '/api/v1/admin/content/drafts/{unitKey}/versions/{versionId}/publish': {
    post: mockPublishDraftVersion,
  },
  '/api/v1/admin/content/schema': {
    get: (request) => {
      draftsStaff(request);
      return { data: mockEditorSchema };
    },
  },
  // A importação não é chamada pelo App.
  '/api/v1/admin/content/units/{unitKey}/draft': {
    post: (request) => {
      draftsStaff(request);
      return { data: { created: false } };
    },
  },
  // Rotas do job de publicação: o App não as chama, mas o tipo exige um mock por rota.
  '/api/v1/admin/content/units/{unitKey}/versions': {
    post: () => ({ data: { versionId: VERSION_ID, created: false, published: true } }),
  },
  // A promoção (8.9) é do job `promote-content.yml`: o App não chama a exportação nem a importação.
  '/api/v1/admin/content/units/{unitKey}/versions/{versionId}/export': {
    get: () => {
      throw new MockProblem(409, 'VERSION_NOT_APPROVED');
    },
  },
  '/api/v1/admin/content/units/{unitKey}/versions/import': {
    post: () => undefined,
  },
  '/api/v1/admin/content/units/{unitKey}/versions/{versionId}': {
    get: () => ({
      data: {
        versionId: VERSION_ID,
        unitKey: 'unit-1',
        schemaVersion: 1,
        order: 1,
        createdAt: '2026-11-14T00:00:00Z',
        published: true,
      },
    }),
  },
};
