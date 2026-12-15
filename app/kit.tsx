import { Redirect } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BADGE_TOAST_ART,
  BadgeToast,
  Confetti,
  Alex,
  ALEX_POSES,
  AlexAvatar,
  AvatarPortrait,
  Button,
  Card,
  ChoiceCard,
  ExpressionCard,
  ExpressionSheet,
  FeedbackSheet,
  MATCH_STATES,
  GAP_STATES,
  GapSlot,
  MatchCard,
  MicButton,
  MODE_TAGS,
  resultLine,
  ModeTag,
  NoticeSheet,
  ProgressBar,
  SceneFrame,
  SceneSplit,
  SCENES,
  SectionIndex,
  SpeechBubble,
  StatusBanner,
  Checkbox,
  TextField,
  TextLink,
  RatingScale,
  TrueFalseRow,
  WordChip,
  XpChip,
  XpChipLight,
  type ButtonVariant,
  type CardTone,
  type ChoiceState,
  type MatchState,
  type RatingPoint,
  type StatusBannerTone,
  type TrueFalseKey,
  type WordChipState,
} from '../src/ui';
import { LockedBadgeArt, MEDIA, MediaImage } from '../src/media/registry';
import { privacyText } from '../src/player/speechPrivacy';
import { color, size, spacing, typography } from '../src/ui/tokens';
import { HOME_PATH } from '../src/navigation/home';

const VARIANTS: ButtonVariant[] = ['primary', 'ghost', 'success', 'danger', 'reward', 'disabled'];
const TONES: CardTone[] = ['neutral', 'selected', 'wrong', 'right', 'reward'];
const CHIP_STATES: WordChipState[] = ['idle', 'placed', 'used', 'right', 'wrong'];
const PROGRESS_STEPS = [0, 0.25, 0.5, 1];
const CHOICES = ["I'm from Brazil.", 'I from Brazil.', 'I am Brazil.', 'I is from Brazil.'];
const EXPRESSION = {
  expressionKey: 'im-new-here',
  term: "I'm new here",
  meaning: 'Usado para dizer que você chegou há pouco a um lugar e ainda não conhece bem as pessoas.',
  examples: ["Sorry, I'm new here.", "I'm new here, so I don't know anyone yet."],
};
const CHOICE_STATES: ChoiceState[] = ['neutral', 'selected', 'wrong', 'right'];
const MATCH_KIT_LABELS: Record<MatchState, string> = {
  neutral: 'Cartão livre',
  selected: 'Cartão selecionado',
  paired: 'Cartão ligado',
  right: 'Cartão certo, travado',
  wrong: 'Cartão errado, travado',
};
const BANNERS: { tone: StatusBannerTone; text: string; action?: string }[] = [
  { tone: 'offline', text: 'Sem conexão. Assim que a rede voltar, você continua daqui.' },
  { tone: 'notice', text: 'Seu progresso fica só neste aparelho até você entrar na conta.' },
  { tone: 'quiet', text: 'Confirme seu e-mail para poder recuperar a senha.', action: 'Reenviar' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.eyebrow} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Catálogo do kit (história 1.8, Decisão 1). Só em desenvolvimento: no release, volta para `/`. */
function KitCatalog() {
  const [xp, setXp] = useState(20);
  const [step, setStep] = useState(1);
  const [placed, setPlaced] = useState(false);
  const [selected, setSelected] = useState<CardTone | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [truth, setTruth] = useState<TrueFalseKey | null>(null);
  const [rating, setRating] = useState<RatingPoint | null>(4);
  const [name, setName] = useState('');
  const [dictionary, setDictionary] = useState(false);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState(false);
  const [confetti, setConfetti] = useState(0);
  const [toast, setToast] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [section, setSection] = useState(0);
  const progress = PROGRESS_STEPS[step % PROGRESS_STEPS.length] ?? 0;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1} accessibilityRole="header">
          Kit do App
        </Text>

        <Section title="BOTÕES">
          {VARIANTS.map((variant) => (
            <Button key={variant} label={variant} variant={variant} fullWidth onPress={() => {}} />
          ))}
          <Button label="Continuar" variant="success" icon="check" fullWidth onPress={() => {}} />
          <Button label="Pequeno" small onPress={() => {}} />
          <Button label="Desabilitado (prop)" disabled fullWidth onPress={() => {}} />
          <Button label="Salvando…" busy fullWidth onPress={() => {}} />
        </Section>

        <Section title="CARTÕES">
          {TONES.map((tone) => (
            <Card key={tone} tone={tone}>
              <Text style={styles.body}>{`Card ${tone}, sem toque`}</Text>
            </Card>
          ))}
          <Card
            tone={selected === 'selected' ? 'selected' : 'neutral'}
            accessibilityLabel="Card tocável"
            onPress={() => setSelected((t) => (t === 'selected' ? null : 'selected'))}
          >
            <Text style={styles.item}>Card tocável (toque para selecionar)</Text>
          </Card>
        </Section>

        <Section title="XP">
          <View style={styles.row}>
            <XpChip xp={xp} />
            <XpChipLight gain={10} />
          </View>
          <View style={styles.row}>
            <Button label="Ganhar XP" small onPress={() => setXp((v) => v + 10)} />
            <Button label="Perder XP" small variant="ghost" onPress={() => setXp((v) => Math.max(0, v - 10))} />
          </View>
        </Section>

        <Section title="PROGRESSO">
          <ProgressBar value={progress} accessibilityLabel="Progresso de exemplo" />
          <Button label="Avançar" small variant="ghost" onPress={() => setStep((s) => s + 1)} />
        </Section>

        <Section title="CHIPS DE PALAVRA">
          <View style={styles.wrap}>
            {CHIP_STATES.map((state) => (
              <WordChip key={state} label={state} state={state} onPress={() => {}} />
            ))}
            <WordChip label="toque" state={placed ? 'placed' : 'idle'} onPress={() => setPlaced((p) => !p)} />
          </View>
        </Section>

        <Section title="CENA E BALÃO">
          <View style={styles.bleed}>
            <SceneFrame>
              <SpeechBubble>Hi, I&apos;m Alex. I&apos;m new here! What&apos;s your name?</SpeechBubble>
            </SceneFrame>
          </View>
          {SCENES.filter((scene) => scene !== 'room').map((scene) => (
            <View key={scene} style={styles.bleed}>
              <SceneFrame scene={scene} testID={`kit-scene-${scene}`}>
                <SpeechBubble>Cena {scene}.</SpeechBubble>
              </SceneFrame>
            </View>
          ))}
          <SpeechBubble avatar="listen">Go ahead, I&apos;m listening!</SpeechBubble>
          <SpeechBubble avatar="wave">Nice to meet you! Where are you from?</SpeechBubble>
        </Section>

        <Section title="FORMULÁRIO COM CENA (SceneSplit)">
          <Text style={styles.body}>
            No computador (web, 960 px ou mais): logo e voltar no topo, a cena com o balão e o painel de 480. Fora dele,
            só o conteúdo.
          </Text>
          <View style={styles.split} testID="kit-scene-split">
            <SceneSplit
              line="Create an account to save your progress and go on to Stage 2."
              back={{ label: 'Back', onPress: () => {} }}
              testID="kit-scene-split-sample"
            >
              <View style={styles.splitPanel}>
                <Text style={styles.h1}>Create your account</Text>
                <TextField label="Email" value="" onChangeText={() => {}} />
                <Button label="CREATE ACCOUNT" onPress={() => {}} fullWidth />
              </View>
            </SceneSplit>
          </View>
        </Section>

        <Section title="ÍNDICE DE SEÇÕES (SectionIndex)">
          <SectionIndex
            label="Sections"
            items={['Sobre esta política', 'O que fica no seu aparelho', 'Seus direitos']}
            current={section}
            onSelect={setSection}
            testID="kit-section-index"
          />
        </Section>

        <Section title="ALEX">
          <View style={styles.row}>
            {ALEX_POSES.map((pose) => (
              <Alex key={pose} pose={pose} size={96} />
            ))}
          </View>
          <View style={styles.row}>
            {ALEX_POSES.map((pose) => (
              <AlexAvatar key={pose} pose={pose} testID={`alex-avatar-${pose}`} />
            ))}
          </View>
        </Section>

        <Section title="AVATAR DO ALUNO">
          <View style={styles.row}>
            <AvatarPortrait look={null} size={72} testID="kit-avatar-default" />
            <AvatarPortrait look={{ hair: 'curly', eyes: 'green' }} size={72} />
            <AvatarPortrait
              look={{ skinTone: 'light brown', height: 'tall', hair: 'short and black', eyes: 'blue' }}
              size={120}
            />
          </View>
        </Section>

        <Section title="RETRATOS E CARTAZES">
          <View style={styles.row}>
            {Object.keys(MEDIA).map((key) => (
              <MediaImage key={key} mediaKey={key} alt={key} testID={`kit-media-${key}`} />
            ))}
          </View>
        </Section>

        <Section title="CAMPO DE TEXTO">
          <TextField
            label="Responda com o seu nome"
            placeholder="Your name"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />
          <TextField label="Sua resposta" placeholder="Type your answer…" multiline testID="text-field-multiline" />
          <TextField label="Campo com dica" hint="De 8 a 64 caracteres." testID="text-field-hint" />
          <TextField label="Campo com erro" error="Confira o e-mail." testID="text-field-error" />
        </Section>

        <Section title="CAIXA DE SELEÇÃO">
          <Checkbox label="Aceito os termos" checked={accepted} onChange={setAccepted} testID="kit-checkbox" />
          <Checkbox label="Desabilitada" checked disabled onChange={() => {}} testID="kit-checkbox-disabled" />
        </Section>

        <Section title="ALTERNATIVAS">
          {CHOICES.map((choice, i) => (
            <ChoiceCard
              key={choice}
              index={i}
              label={choice}
              state={pick === i ? 'selected' : 'neutral'}
              onPress={() => setPick(i)}
            />
          ))}
          {CHOICE_STATES.map((state, i) => (
            <ChoiceCard
              key={state}
              index={i}
              label={`Alternativa ${state}${state === 'wrong' || state === 'right' ? ', travado' : ''}`}
              state={state}
              locked={state === 'wrong' || state === 'right'}
              onPress={() => {}}
              testID={`choice-state-${state}`}
            />
          ))}
          <ChoiceCard
            index={0}
            label="A young man with short brown hair and a teal T-shirt."
            image={<MediaImage mediaKey="test-person" alt="A young man with short brown hair and a teal T-shirt." />}
            onPress={() => {}}
            testID="kit-choice-image"
          />
          <ChoiceCard
            index={1}
            label="Imagem fora do registro: só o alt, Someone else"
            image={<MediaImage mediaKey="kit-unknown" alt="Imagem fora do registro: só o alt" />}
            text={<Text>Someone else</Text>}
            onPress={() => {}}
            testID="kit-choice-image-missing"
          />
        </Section>

        <Section title="VERDADEIRO OU FALSO">
          <TrueFalseRow
            statement="Alex is a freshman."
            states={{
              true: truth === 'true' ? 'selected' : 'neutral',
              false: truth === 'false' ? 'selected' : 'neutral',
            }}
            onChoose={setTruth}
            testID="kit-true-false"
          />
          <TrueFalseRow
            statement="Alex wants to be a doctor."
            states={{ true: 'wrong', false: 'right' }}
            locked
            onChoose={() => {}}
            testID="kit-true-false-graded"
          />
        </Section>

        <Section title="ESCALA 1–5">
          <RatingScale
            name="Confidence"
            value={rating}
            onChange={setRating}
            low="DISAGREE"
            high="AGREE"
            testID="kit-rating"
          />
        </Section>

        <Section title="CARTÕES DO ASSOCIAR">
          {MATCH_STATES.map((state) => {
            const paired = state !== 'neutral' && state !== 'selected';
            return (
              <MatchCard
                key={state}
                label={MATCH_KIT_LABELS[state]}
                state={state}
                {...(paired ? { pair: 1, pairedWith: 'Nice to meet you too!' } : {})}
                locked={state === 'wrong' || state === 'right'}
                onPress={() => {}}
                testID={`match-state-${state}`}
              />
            );
          })}
        </Section>

        <Section title="LACUNAS">
          <View style={styles.wrap}>
            {GAP_STATES.map((state, i) => (
              <GapSlot
                key={state}
                kind="bank"
                index={i + 1}
                state={state}
                value={state === 'empty' ? null : 'meet'}
                locked={state === 'right' || state === 'wrong'}
                onPress={() => {}}
                testID={`gap-bank-${state}`}
              />
            ))}
          </View>
          <View style={styles.wrap}>
            {GAP_STATES.map((state, i) => (
              <GapSlot
                key={state}
                kind="typed"
                index={i + 1}
                state={state}
                value={state === 'empty' ? '' : 'meet'}
                locked={state === 'right' || state === 'wrong'}
                onChangeText={() => {}}
                testID={`gap-typed-${state}`}
              />
            ))}
          </View>
        </Section>

        <Section title="FOLHAS DE FEEDBACK">
          <View style={styles.sheetSlot}>
            <FeedbackSheet
              tone="correct"
              xpGain={7}
              actions={[{ label: 'CONTINUAR', variant: 'success' }]}
              testID="feedback-sheet-correct"
            >
              <Text style={styles.sheetText}>Good morning is the greeting until noon.</Text>
            </FeedbackSheet>
          </View>
          <FeedbackSheet
            tone="wrong"
            result={resultLine(2, 3, 67)}
            actions={[
              { label: 'TENTAR DE NOVO', variant: 'primary' },
              { label: 'VER RESPOSTA', variant: 'ghost' },
            ]}
            testID="feedback-sheet-wrong"
          />
          <FeedbackSheet
            tone="review"
            expected={<Text style={styles.sheetText}>A, Good morning</Text>}
            actions={[{ label: 'CONTINUAR', variant: 'primary' }]}
            testID="feedback-sheet-review"
          />
        </Section>

        <Section title="EXPRESSÃO ÚTIL">
          <ExpressionCard expression={EXPRESSION} testID="kit-expression-card" />
          <Button label="Abrir a folha" variant="ghost" small onPress={() => setDictionary(true)} />
          <ExpressionSheet expression={dictionary ? EXPRESSION : null} onClose={() => setDictionary(false)} />
        </Section>

        <Section title="MICROFONE">
          <MicButton listening={listening} onPress={() => setListening((value) => !value)} testID="kit-mic" />
          <MicButton disabled testID="kit-mic-off" />
          <Button label="Não posso falar agora" variant="ghost" fullWidth onPress={() => setNotice(true)} />
          <Button label="Permitir microfone" variant="ghost" small onPress={() => {}} />
          <TextLink label="Política de privacidade" onPress={() => {}} testID="kit-link" />
          <NoticeSheet
            open={notice}
            text={privacyText()}
            confirmLabel="ENTENDI"
            onConfirm={() => setNotice(false)}
            declineLabel="Não posso falar agora"
            onDecline={() => setNotice(false)}
            onRequestClose={() => setNotice(false)}
            testID="kit-notice"
          />
        </Section>

        <Section title="FAIXAS DE ESTADO">
          {BANNERS.map(({ tone, text, action }) => (
            <StatusBanner
              key={tone}
              tone={tone}
              text={text}
              action={action ? { label: action, onPress: () => {} } : undefined}
              testID={`status-banner-${tone}`}
            />
          ))}
          <StatusBanner tone="notice" text="Faixa sem ação" testID="status-banner-plain" />
        </Section>

        <Section title="BADGES">
          <View style={styles.row}>
            <View accessible accessibilityRole="image" accessibilityLabel="Badge travado" testID="kit-badge-locked">
              <LockedBadgeArt size={72} />
            </View>
          </View>
          {toast > 0 ? (
            <BadgeToast
              key={toast}
              name="Sharp Mind"
              criteria="Get 10 activities right on the first try."
              art={<MediaImage mediaKey="badge-sharp-mind" alt="Sharp Mind" size={BADGE_TOAST_ART} />}
              onHide={() => setToast(0)}
              testID="kit-badge-toast"
            />
          ) : null}
          <Button label="Mostrar aviso" small variant="ghost" onPress={() => setToast((n) => n + 1)} />
        </Section>

        <Section title="CONFETE">
          <View style={styles.confetti}>
            <Confetti key={confetti} height={size.confettiFall / 2} testID="kit-confetti" />
          </View>
          <Button label="Soltar de novo" small variant="ghost" onPress={() => setConfetti((n) => n + 1)} />
        </Section>

        <Section title="TAGS DE MODO">
          <View style={styles.wrap}>
            {MODE_TAGS.map((label) => (
              <ModeTag key={label} label={label} testID={`mode-tag-${label}`} />
            ))}
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function KitScreen() {
  if (!__DEV__) return <Redirect href={HOME_PATH} />;
  return <KitCatalog />;
}

const styles = StyleSheet.create({
  // Espaço para o Alex que espia por cima da folha de Acerto.
  sheetSlot: { paddingTop: size.sheetAlex },
  sheetText: { ...typography.body, color: color.ink },
  screen: { flex: 1, backgroundColor: color.canvas },
  content: { paddingHorizontal: spacing.screenX, paddingVertical: spacing[6], gap: spacing[6] },
  section: { gap: spacing.half },
  h1: { ...typography.h1, color: color.ink },
  eyebrow: { ...typography.eyebrow, color: color.mutedStrong, textTransform: 'uppercase' },
  body: { ...typography.body, color: color.ink },
  item: { ...typography.item, color: color.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  // O confete cai dentro desta caixa.
  confetti: { height: size.confettiFall / 2, backgroundColor: color.surface },
  // A cena tem o recuo próprio de 14 dp: sai da margem da tela.
  bleed: { marginHorizontal: -spacing.screenX },
  // A amostra do `SceneSplit` numa caixa de altura fixa (a peça ocupa a altura do pai).
  split: { height: 560, overflow: 'hidden', marginHorizontal: -spacing.screenX },
  splitPanel: { flex: 1, gap: spacing[4], padding: spacing.screenX, justifyContent: 'center' },
});
