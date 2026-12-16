// Copy da página pública (6.1 e 6.6; EXPERIENCE.md, "Página pública (web)" e
// "Versão em português"), em inglês e em português, sem números (UX-DR148). Sem
// camada de i18n: as duas versões têm as mesmas chaves, e a tela escolhe uma pelo
// idioma do seletor. O balão do Alex e as amostras do How it works ficam em
// inglês nas duas: são o conteúdo da aula. [ASSUMPTION: copy]
import { PRIVACY_LINK, TERMS_LINK } from '../legal/paths';

/** O idioma da página pública. Só ela troca: as telas do App são sempre em inglês. */
export type LandingLang = 'en' | 'pt';

/** Os idiomas na ordem do seletor; a página abre no primeiro. */
export const LANDING_LANGS = ['en', 'pt'] as const satisfies readonly LandingLang[];
export const DEFAULT_LANDING_LANG: LandingLang = LANDING_LANGS[0];

/** O `lang` do documento em cada idioma. */
export const HTML_LANG: Record<LandingLang, string> = { en: 'en', pt: 'pt-BR' };

/** O nome de cada idioma no seletor, na própria língua, igual nas duas versões. */
export const LANGUAGE_NAMES: Record<LandingLang, string> = { en: 'English', pt: 'Português' };

/** A fala do Alex no hero: em inglês nas duas versões. */
export const HERO_BUBBLE = "Hi! I'm Alex. Looks like we're roommates. What's your name?";

export type FaqEntry = {
  /** Chave estável entre as versões: a pergunta aberta segue aberta ao trocar de idioma. */
  id: string;
  question: string;
  answer: string;
  /** A resposta com release Android (`EXPO_PUBLIC_PLAY_LISTING_URL`), quando muda. */
  answerPlay?: string;
};

type HowCard = { title: string; text: string };

export type LandingCopy = {
  /** Nome do grupo do seletor de idioma, para o leitor de tela. */
  languageLabel: string;
  navHow: string;
  navFaq: string;
  signIn: string;
  badge: string;
  title: string;
  body: string;
  note: string;
  playLink: string;
  tryNow: string;
  signUp: string;
  howEyebrow: string;
  howTitle: string;
  howCards: readonly [HowCard, HowCard, HowCard];
  whoEyebrow: string;
  whoTitle: string;
  whoBody: string;
  whoPoints: readonly [string, string, string];
  faqTitle: string;
  /** As perguntas, na ordem; a primeira abre aberta. */
  faq: readonly FaqEntry[];
  bandTitle: string;
  footer: string;
  privacyLink: string;
  termsLink: string;
};

const EN: LandingCopy = {
  languageLabel: 'Language',
  navHow: 'How it works',
  navFaq: 'FAQ',
  signIn: 'SIGN IN',
  badge: 'FREE · BY UNIFAL-MG',
  title: 'Your first day at college. In English.',
  body: 'Meet Alex, your new roommate, and learn to introduce yourself by speaking, writing and playing. Start right now, no account needed.',
  note: 'Works on your phone and computer.',
  playLink: 'Also on Google Play.',
  tryNow: 'TRY IT NOW',
  signUp: 'CREATE ACCOUNT',
  howEyebrow: 'HOW IT WORKS',
  howTitle: 'You learn by living the day, not by memorizing lists.',
  howCards: [
    { title: 'Talk with Alex', text: 'Real conversations from a real first day. Your choices shape the story.' },
    { title: 'Say it out loud', text: 'Tap the mic and speak. We check the words, not your accent.' },
    { title: 'Write and play', text: 'Fill in the gaps, build sentences and get Grammar Time when you need it.' },
  ],
  whoEyebrow: 'WHO MAKES IT',
  whoTitle: 'An extension project of UNIFAL-MG.',
  whoBody:
    'Lessons written by the Letras team, built by students and teachers at the university. Free forever: no fees, no subscription, no ads.',
  whoPoints: ['No fees', 'No ads', 'Made for beginners'],
  faqTitle: 'Questions',
  faq: [
    {
      id: 'account',
      question: 'Do I need an account to start?',
      answer: 'No. Try the first stage right away. Create an account when you want to keep your progress.',
    },
    { id: 'free', question: 'Is it really free?', answer: "Yes. It's a university extension project." },
    {
      id: 'beginner',
      question: "I'm a total beginner. Is it for me?",
      answer: 'Yes. Alex starts with hello and your name.',
    },
    {
      id: 'where',
      question: 'Where can I use it?',
      answer: 'In the browser on your phone or computer.',
      answerPlay: 'In the browser on your phone or computer, and on Android.',
    },
  ],
  bandTitle: 'Alex is waiting for you.',
  footer: 'An extension project of UNIFAL-MG.',
  privacyLink: PRIVACY_LINK,
  termsLink: TERMS_LINK,
};

const PT: LandingCopy = {
  languageLabel: 'Idioma',
  navHow: 'Como funciona',
  navFaq: 'Perguntas',
  signIn: 'ENTRAR',
  badge: 'GRÁTIS · DA UNIFAL-MG',
  title: 'Seu primeiro dia na faculdade. Em inglês.',
  body: 'Conheça Alex, seu novo colega de quarto, e aprenda a se apresentar falando, escrevendo e jogando. Comece agora, sem criar conta.',
  note: 'Funciona no celular e no computador.',
  playLink: 'Também na Google Play.',
  tryNow: 'EXPERIMENTAR AGORA',
  signUp: 'CRIAR CONTA',
  howEyebrow: 'COMO FUNCIONA',
  howTitle: 'Você aprende vivendo o dia, não decorando listas.',
  howCards: [
    { title: 'Converse com Alex', text: 'Conversas de um primeiro dia de verdade. Suas escolhas mudam a história.' },
    { title: 'Fale em voz alta', text: 'Toque no microfone e fale. A gente confere as palavras, não o sotaque.' },
    { title: 'Escreva e jogue', text: 'Complete lacunas, monte frases e veja o Grammar Time quando precisar.' },
  ],
  whoEyebrow: 'QUEM FAZ',
  whoTitle: 'Um projeto de extensão da UNIFAL-MG.',
  whoBody:
    'Aulas escritas pela equipe de Letras, feitas por alunos e professores da universidade. Grátis para sempre: sem taxas, sem assinatura, sem anúncios.',
  whoPoints: ['Sem taxas', 'Sem anúncios', 'Feito para iniciantes'],
  faqTitle: 'Perguntas',
  faq: [
    {
      id: 'account',
      question: 'Preciso de conta para começar?',
      answer: 'Não. Faça o primeiro estágio agora mesmo. Crie uma conta quando quiser guardar seu progresso.',
    },
    { id: 'free', question: 'É grátis mesmo?', answer: 'Sim. É um projeto de extensão da universidade.' },
    {
      id: 'beginner',
      question: 'Nunca estudei inglês. É para mim?',
      answer: 'Sim. Alex começa pelo hello e pelo seu nome.',
    },
    {
      id: 'where',
      question: 'Onde eu uso?',
      answer: 'No navegador do celular ou do computador.',
      answerPlay: 'No navegador do celular ou do computador e no Android.',
    },
    // Só em português: quem lê esta versão precisa saber que o App é em inglês.
    {
      id: 'app-language',
      question: 'O App é em português?',
      answer: 'Não. Tudo no App é em inglês simples, feito para quem está começando.',
    },
  ],
  bandTitle: 'Alex está esperando por você.',
  footer: 'Um projeto de extensão da UNIFAL-MG.',
  privacyLink: 'Política de privacidade',
  termsLink: 'Termos de uso',
};

export const LANDING_COPY: Record<LandingLang, LandingCopy> = { en: EN, pt: PT };

/** As perguntas do FAQ no idioma, com a resposta da Play quando há release Android. */
export function faqItems(lang: LandingLang, play: boolean): { id: string; question: string; answer: string }[] {
  return LANDING_COPY[lang].faq.map(({ id, question, answer, answerPlay }) => ({
    id,
    question,
    answer: play && answerPlay ? answerPlay : answer,
  }));
}
