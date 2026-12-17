import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '../api/client';
import { messageFor } from '../api/errors';
import { ACCOUNT_PATH } from '../auth/accountPaths';
import { ConfirmationBanner, studentGreeting } from '../auth/StudentHome';
import { badgeLabel, latestBadge, useBadges } from '../badges/badges';
import { BADGES_ROUTE } from '../badges/paths';
import { MediaImage } from '../media/registry';
import { RemoteMediaProvider } from '../media/remote';
import type { StudentProfile } from '../auth/student';
import { useOnline } from '../network/useOnline';
import { OFFLINE_LABEL, OFFLINE_TEXT } from '../network/text';
import { useKeyboardShortcuts } from '../player/keyboard';
import { playerHref } from '../player/playerRoute';
import { reportReadFailure } from '../player/studentProgress';
import { renderPlain, useRenderVars, type RenderContext } from '../renderer';
import { SURVEY_PATH, TAKE_SURVEY } from '../survey/paths';
import { useSurveyStatus } from '../survey/survey';
import {
  AlexWave,
  Button,
  Card,
  Icon,
  Pressable3D,
  ProgressBar,
  Room,
  StatusBanner,
  StudentShell,
  useShellContentStyle,
  useShellKeysHint,
  XpChip,
} from '../ui';
import { color, fontFamily, layout, rounded, size, spacing, typography } from '../ui/tokens';
import {
  comingSoonUnits,
  focusUnit,
  useDashboard,
  type Dashboard,
  type DashboardNext,
  type DashboardStage,
  type DashboardUnit,
} from './dashboard';

// Copy do painel (2.5, UX-DR100 a UX-DR102, EXPERIENCE.md Voice and Tone).
/** O subtítulo do cabeçalho (EXPERIENCE.md, Voice and Tone; UX-DR100). */
/** O botão de perfil do cabeçalho (2.9), que abre a Conta. [ASSUMPTION: copy] */
export const ACCOUNT_LABEL = 'Account';
const ACCOUNT_ICON = 26;
export const DASHBOARD_SUBTITLE = 'Ready to continue your first day?';
export const DASHBOARD_START = 'START';
export const DASHBOARD_CONTINUE = 'CONTINUE';
export const DASHBOARD_RETRY = 'TRY AGAIN';
export const DASHBOARD_LOADING = 'Loading your dashboard';
export const STAGES_EYEBROW = 'STAGES';
export const STAT_XP = 'TOTAL XP';
export const STAT_BADGES = 'BADGES';
export const STAT_STAGES = 'STAGES';
export const STAT_RESULT = 'AVERAGE RESULT';
/** O Resultado médio sem nenhuma Atividade corrigida (UX-DR101). */
export const NO_RESULT = '–';
// [ASSUMPTION: copy] Textos propostos na 2.5, a revisar com UX.
export const NO_RESULT_LABEL = 'Average result: no result yet';
export const NO_UNIT = 'No unit available right now.';
export const ALL_DONE = "You've finished the stages available. The next ones are coming soon.";
/** A Unidade "em breve" (3.9, EXPERIENCE.md): travada até a anterior concluir; depois, destravada e ainda em breve. */
export const lockedUnitLine = (order: number) => `Finish Unit ${order - 1} to unlock`;
export const UNLOCKED_SOON = 'Unlocked · coming soon';
/** A linha do cartão "em breve": `locked` vem da API (o App não calcula desbloqueio). */
export const comingSoonLine = (unit: Pick<DashboardUnit, 'order' | 'locked'>) =>
  unit.locked === false ? UNLOCKED_SOON : lockedUnitLine(unit.order);
/** O rótulo do leitor de tela do cartão "em breve": o mesmo texto, com vírgula no lugar do "·". */
export const comingSoonLabel = (title: string, unit: Pick<DashboardUnit, 'order' | 'locked'>) =>
  `${title}, ${comingSoonLine(unit).replace(' · ', ', ')}`;
/** O que o leitor de tela diz de cada número e da barra da Unidade. [ASSUMPTION: copy] */
export const spokenXp = (xp: number) => `Total XP: ${xp}`;
export const spokenBadges = (count: number) => `Badges: ${count}`;
/** O stat BADGES é o botão que abre a tela Badges (3.16): "Badges: 2. Open badges.". [ASSUMPTION: copy] */
export const openBadgesLabel = (count: number) => `${spokenBadges(count)}. Open badges.`;
export const spokenStages = (done: number, total: number) => `Stages: ${done} of ${total}`;
export const spokenResult = (pct: number) => `Average result: ${pct}%`;
export const UNIT_PROGRESS_LABEL = 'Stages completed';
export const LOCKED_HINT = 'Finish the previous stage to unlock.';
/** A Atividade nova num Estágio já concluído (3.8, AD-9, FR-29). [ASSUMPTION: copy] */
export const OPTIONAL_LINE = 'New activity · optional';
export const OPTIONAL_TRY = 'TRY IT';
/** O que o leitor de tela ouve do TRY IT, para saber de qual Estágio é. */
export const optionalLabel = (number: number, title: string) =>
  `Try the new optional activity in stage ${number}, ${title}`;
/** O último Badge ganho, na tela inicial do computador (7.1). [ASSUMPTION: copy] */
export const LATEST_BADGE = 'LATEST BADGE';
export const latestBadgeLabel = (name: string) => `Latest badge: ${name}`;
/** A entrada da pesquisa de satisfação (3.10, EXPERIENCE.md), até ser respondida. */
export { TAKE_SURVEY };

/** O eyebrow do cartão da Unidade: "UNIT 1 · 0 OF 1 STAGES". */
export const unitEyebrow = (unit: DashboardUnit) =>
  `UNIT ${unit.order} · ${unit.stagesCompleted} OF ${unit.stagesTotal} STAGES`;
/** Onde o Aluno está no Estágio atual: "ACTIVITY 3 OF 13". */
export const nextLine = (position: number, total: number) => `ACTIVITY ${position} OF ${total}`;
/** O que o leitor de tela diz do Cartão de Estágio. */
export const stageLabel = (number: number, title: string, state: DashboardStage['state']) =>
  state === 'LOCKED'
    ? `Stage ${number}, ${title}. ${LOCKED_HINT}`
    : `Stage ${number}, ${title}${state === 'COMPLETED' ? ', completed' : ', current'}`;

/** O bloco de 50 px do Cartão de Estágio (DESIGN.md, Components). */
const STAGE_BLOCK = 50;
/** A arte do último Badge na tela inicial do computador (mock aprovado, 7.1). */
const LATEST_BADGE_ART = 56;
/** A saudação no cabeçalho do computador: 36/40, peso 900 (EXPERIENCE.md, 7.1). */
const HERO_GREETING = { ...typography.display, fontSize: 36, lineHeight: 40 };
/** Cartão bloqueado: 60% de opacidade (UX-DR47). */
const LOCKED_OPACITY = 0.6;

/** Título do conteúdo em texto puro, com as Variáveis do Aluno; falha vira vazio. */
function plain(text: DashboardUnit['title'], context: RenderContext): string {
  try {
    return renderPlain(text, context.vars, context.pronoun);
  } catch {
    return '';
  }
}

/**
 * O painel do Aluno (2.5), a raiz com sessão: o cabeçalho azul com a saudação
 * e o chip de XP, as faixas do e-mail (2.2, 2.8), o cartão da Unidade em foco
 * com COMEÇAR/CONTINUAR, as estatísticas, os Cartões de Estágio, as Unidades
 * "em breve" ("Finish Unit 1 to unlock" ou "Unlocked · coming soon", pelo
 * `locked` da API, 3.9) e o Sair (até a 2.9). Tudo vem do `GET /students/me/dashboard`.
 * Sem rede, o painel do cache fica, com a faixa offline e sem abrir o player.
 * No computador (7.1), na casca com a navegação lateral (sem o ícone da Conta):
 * o cabeçalho vira o cartão azul com o quarto e Alex, e o corpo, duas colunas 2:1
 * (Unidade, pesquisa e Estágios | os números, o último Badge e o "em breve").
 */
export function StudentDashboard({ student }: { student: StudentProfile }) {
  return (
    <StudentShell current="home" maxWidth={layout.desktopContentMax}>
      <DashboardScreen student={student} />
    </StudentShell>
  );
}

function DashboardScreen({ student }: { student: StudentProfile }) {
  const router = useRouter();
  const online = useOnline();
  const query = useDashboard();
  const context = useRenderVars();
  // Só existe dentro da casca no computador: é ele que liga o layout de computador aqui.
  const shell = useShellContentStyle();
  const desktop = shell !== null;
  const { data, error, isPending, refetch, isFetching } = query;
  const open = (href: ReturnType<typeof playerHref>) => router.navigate(href);

  // A falha da leitura vai ao Sentry (menos sem rede e o 401, que fica com o ponto único da 2.3).
  useEffect(() => {
    if (error) reportReadFailure(error);
  }, [error]);

  // A rede voltou: o painel é relido.
  const wasOnline = useRef(online);
  useEffect(() => {
    const back = online && !wasOnline.current;
    wasOnline.current = online;
    if (back) void refetch();
  }, [online, refetch]);

  // Teclado no computador (7.3): Enter, com o foco fora de um controle, é o START/CONTINUE da Unidade
  // em foco, com as mesmas travas (sem `next` ou sem rede, nada). Só com a tela inicial em foco na
  // pilha: o player aberto por cima tem a própria camada.
  const focused = useIsFocused();
  const unit = focusUnit(data);
  const next = unit?.next;
  const play =
    online && unit && next
      ? () => open(playerHref({ unidade: unit.unitKey, estagio: next.stageKey, atividade: next.activityKey }))
      : null;
  useKeyboardShortcuts({ primary: play }, desktop && focused);
  // A dica "Press Enter…" da navegação só quando o Enter age (sem rede, sem `next`, carregando ou
  // na falha sem painel, ela some).
  useShellKeysHint(play !== null && !(isPending && !error));

  if (isPending && !error) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]} testID="dashboard-loading">
        <ActivityIndicator size="large" color={color.blue} accessibilityLabel={DASHBOARD_LOADING} />
      </SafeAreaView>
    );
  }

  const name = data?.name ?? student.name;
  const banner = online ? null : <StatusBanner tone="offline" text={OFFLINE_TEXT} />;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']} testID="student-dashboard">
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={desktop ? [shell, styles.desktopPage] : styles.page}>
          {desktop ? (
            <View style={styles.hero} testID="dashboard-hero">
              <View style={styles.heroText}>
                {banner}
                <View style={styles.heroTitle}>
                  <Text style={styles.heroGreeting} accessibilityRole="header">
                    {studentGreeting(name)}
                  </Text>
                  {data ? <XpChip xp={data.xpTotal} /> : null}
                </View>
                {unit?.next ? <Text style={styles.subtitle}>{DASHBOARD_SUBTITLE}</Text> : null}
              </View>
              {/* O quarto com Alex acenando: decorativos, fora da árvore de acessibilidade. */}
              <View
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                aria-hidden
                style={styles.heroScene}
                testID="dashboard-hero-scene"
              >
                <Room />
                <View style={styles.heroAlex}>
                  <AlexWave size={layout.heroAlex} />
                </View>
              </View>
            </View>
          ) : (
            <SafeAreaView style={styles.header} edges={['top']}>
              {banner}
              <View style={styles.headerRow}>
                <View style={styles.headerText}>
                  <Text style={styles.greeting} accessibilityRole="header">
                    {studentGreeting(name)}
                  </Text>
                  {unit?.next ? <Text style={styles.subtitle}>{DASHBOARD_SUBTITLE}</Text> : null}
                </View>
                {data ? <XpChip xp={data.xpTotal} /> : null}
                <Pressable3D
                  accessibilityLabel={ACCOUNT_LABEL}
                  onPress={() => router.navigate(ACCOUNT_PATH)}
                  edge={{ color: color.blue, height: 0 }}
                  minHeight={size.touchMin}
                  style={styles.account}
                  testID="dashboard-account"
                >
                  <Icon name="user" size={ACCOUNT_ICON} color={color.surface} />
                </Pressable3D>
              </View>
            </SafeAreaView>
          )}
          {/* A faixa do e-mail fica na mesma posição nos dois layouts: trocar de layout não a remonta. */}
          <View style={desktop ? styles.desktopBody : styles.body}>
            {student.emailConfirmed ? null : (
              <ConfirmationBanner email={student.email} overdue={student.emailConfirmationOverdue} />
            )}
            {data ? (
              <DashboardBody data={data} unit={unit} online={online} context={context} open={open} desktop={desktop} />
            ) : (
              <View style={styles.failure}>
                {/* Sem rede, a faixa offline já diz o que houve: uma mensagem só, e TENTAR DE NOVO espera a rede. */}
                {online ? (
                  <Text style={styles.failureText} accessibilityRole="alert" accessibilityLiveRegion="polite">
                    {messageFor(error instanceof ApiError ? error.code : undefined)}
                  </Text>
                ) : null}
                <Button
                  label={DASHBOARD_RETRY}
                  disabled={!online}
                  busy={isFetching}
                  onPress={() => void refetch()}
                  fullWidth
                  testID="dashboard-retry"
                />
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DashboardBody({
  data,
  unit,
  online,
  context,
  open,
  desktop,
}: {
  data: Dashboard;
  unit: DashboardUnit | undefined;
  online: boolean;
  context: RenderContext;
  open: (href: ReturnType<typeof playerHref>) => void;
  desktop: boolean;
}) {
  const router = useRouter();
  const soon = comingSoonUnits(data);
  const stages = unit && Array.isArray(unit.stages) ? unit.stages : [];
  const average = unit?.averageResultPct;
  const stats = (
    <View style={styles.stats}>
      <Stat label={STAT_XP} value={String(data.xpTotal)} spoken={spokenXp(data.xpTotal)} />
      <Stat
        label={STAT_BADGES}
        value={String(data.badgeCount)}
        spoken={openBadgesLabel(data.badgeCount)}
        onPress={() => router.navigate(BADGES_ROUTE)}
        testID="dashboard-badges"
      />
      <Stat
        label={STAT_STAGES}
        value={unit ? `${unit.stagesCompleted}/${unit.stagesTotal}` : '0/0'}
        spoken={unit ? spokenStages(unit.stagesCompleted, unit.stagesTotal) : spokenStages(0, 0)}
      />
      <Stat
        label={STAT_RESULT}
        value={typeof average === 'number' ? `${average}%` : NO_RESULT}
        spoken={typeof average === 'number' ? spokenResult(average) : NO_RESULT_LABEL}
      />
    </View>
  );
  // No computador, o "em breve" fica na coluna da direita: o STAGES só encabeça os Cartões de Estágio.
  const eyebrow = desktop ? stages.length > 0 : stages.length > 0 || soon.length > 0;
  // Celular: uma pilha só, na ordem de sempre. Computador: as duas colunas 2:1.
  return (
    <View style={desktop ? styles.columns : styles.stack}>
      <View style={desktop ? styles.main : styles.stack}>
        <UnitCard unit={unit} online={online} context={context} open={open} />
        <SurveyEntry completed={unitsOf(data).some((entry) => entry.completed === true)} online={online} />
        {desktop ? null : stats}
        {eyebrow ? <Text style={styles.eyebrow}>{STAGES_EYEBROW}</Text> : null}
        {unit && stages.length > 0 ? (
          <View style={desktop ? styles.stageGrid : styles.stack} testID="dashboard-stages">
            {stages.map((stage, index) => (
              <View key={stage.stageKey} style={desktop ? styles.stageCell : null}>
                <StageCard
                  number={index + 1}
                  stage={stage}
                  title={plain(stage.title, context)}
                  next={unit.next?.stageKey === stage.stageKey ? unit.next : undefined}
                  online={online}
                  onOpen={() => open(playerHref({ unidade: unit.unitKey, estagio: stage.stageKey }))}
                  onOptional={(optional) =>
                    open(
                      playerHref({
                        unidade: unit.unitKey,
                        estagio: optional.stageKey,
                        atividade: optional.activityKey,
                      }),
                    )
                  }
                />
              </View>
            ))}
          </View>
        ) : null}
      </View>
      {desktop || soon.length > 0 ? (
        <View style={desktop ? styles.aside : styles.stack} testID={desktop ? 'dashboard-aside' : undefined}>
          {desktop ? stats : null}
          {desktop ? <LatestBadge count={data.badgeCount} /> : null}
          {soon.map((entry) => {
            const title = plain(entry.title, context);
            const line = comingSoonLine(entry);
            const locked = entry.locked !== false;
            return (
              <View
                key={entry.unitKey}
                accessible
                accessibilityLabel={comingSoonLabel(title, entry)}
                style={locked ? styles.locked : null}
                testID={`coming-soon-${entry.unitKey}`}
              >
                <Card dashed={desktop}>
                  <View style={styles.stageRow}>
                    <View style={[styles.block, locked ? styles.blockLocked : styles.blockSoon]}>
                      <Icon
                        name={locked ? 'lock' : 'star'}
                        size={size.stateIcon}
                        color={locked ? color.muted : color.goldDk}
                      />
                    </View>
                    <View style={styles.stageText}>
                      <Text style={styles.stageTitle}>{title}</Text>
                      <Text style={styles.meta}>{line}</Text>
                    </View>
                  </View>
                </Card>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/**
 * O último Badge ganho (7.1, só no computador): `Card` `reward` com a arte de 56
 * e o nome, lido "Latest badge: <nome>". Só pede `GET /students/me/badges` com
 * `badgeCount` acima de 0; sem Badge, ou sem nenhuma leitura que deu certo, o
 * cartão não aparece. A falha vai ao Sentry (menos sem rede e o 401); a
 * releitura que falha mantém o cartão do cache.
 */
function LatestBadge({ count }: { count: number }) {
  const { data, error } = useBadges(count > 0);
  useEffect(() => {
    if (error) reportReadFailure(error);
  }, [error]);
  // A releitura que falha (sem rede, 5xx) mantém o cartão do cache; sem dados, ele não aparece.
  if (count <= 0 || !data) return null;
  const badge = latestBadge(Array.isArray(data?.badges) ? data.badges : null);
  if (!badge) return null;
  return (
    <View accessible accessibilityLabel={latestBadgeLabel(badge.name)} testID="dashboard-latest-badge">
      <Card tone="reward">
        <View style={styles.stageRow}>
          <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
            <RemoteMediaProvider media={[data.media]}>
              <MediaImage
                mediaKey={badge.mediaKey}
                alt={badgeLabel(badge)}
                size={LATEST_BADGE_ART}
                testID={`dashboard-latest-badge-${badge.badgeKey}`}
              />
            </RemoteMediaProvider>
          </View>
          <View style={styles.stageText}>
            <Text style={styles.latestEyebrow}>{LATEST_BADGE}</Text>
            <Text style={styles.stageTitle}>{badge.name}</Text>
          </View>
        </View>
      </Card>
    </View>
  );
}

/** As Unidades da resposta; fora do contrato, nenhuma. */
function unitsOf(data: Dashboard): DashboardUnit[] {
  return Array.isArray(data.units) ? data.units.filter(Boolean) : [];
}

/**
 * TAKE THE QUICK SURVEY (3.10, UX-DR107): só com uma Unidade `completed` e a
 * pesquisa com `answered: false` (sem resposta da leitura, o botão não
 * aparece). A consulta só roda com Unidade concluída.
 */
function SurveyEntry({ completed, online }: { completed: boolean; online: boolean }) {
  const router = useRouter();
  const survey = useSurveyStatus(completed);
  if (!completed || survey.data?.answered !== false) return null;
  return (
    <Button
      label={online ? TAKE_SURVEY : OFFLINE_LABEL}
      variant="reward"
      disabled={!online}
      onPress={() => router.navigate(SURVEY_PATH)}
      fullWidth
      testID="dashboard-survey"
    />
  );
}

/** O cartão da Unidade em foco: eyebrow, título, barra de Estágios e COMEÇAR/CONTINUAR. */
function UnitCard({
  unit,
  online,
  context,
  open,
}: {
  unit: DashboardUnit | undefined;
  online: boolean;
  context: RenderContext;
  open: (href: ReturnType<typeof playerHref>) => void;
}) {
  if (!unit) {
    return (
      <Card testID="unit-card">
        <Text style={styles.body15}>{NO_UNIT}</Text>
      </Card>
    );
  }
  const { next } = unit;
  const ratio = unit.stagesTotal > 0 ? unit.stagesCompleted / unit.stagesTotal : 0;
  return (
    <Card testID="unit-card">
      <View style={styles.unit}>
        <Text style={styles.eyebrow}>{unitEyebrow(unit)}</Text>
        <Text style={styles.unitTitle}>{plain(unit.title, context)}</Text>
        <ProgressBar value={ratio} accessibilityLabel={UNIT_PROGRESS_LABEL} testID="unit-progress" />
        {next ? (
          <Button
            label={online ? (unit.started ? DASHBOARD_CONTINUE : DASHBOARD_START) : OFFLINE_LABEL}
            disabled={!online}
            onPress={() =>
              open(playerHref({ unidade: unit.unitKey, estagio: next.stageKey, atividade: next.activityKey }))
            }
            fullWidth
            testID="dashboard-play"
          />
        ) : (
          <Text style={styles.body15}>{ALL_DONE}</Text>
        )}
      </View>
    </Card>
  );
}

/** Um número do painel, lido como um todo pelo leitor de tela. */
/** Um número da grade, lido como um todo; com `onPress` (o BADGES, 3.16), o cartão é um botão. */
function Stat({
  label,
  value,
  spoken,
  onPress,
  testID,
}: {
  label: string;
  value: string;
  spoken: string;
  onPress?: () => void;
  testID?: string;
}) {
  const content = (
    <>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.eyebrow}>{label}</Text>
    </>
  );
  if (onPress) {
    return (
      <View style={styles.stat}>
        <Card onPress={onPress} accessibilityLabel={spoken} testID={testID}>
          {content}
        </Card>
      </View>
    );
  }
  return (
    <View style={styles.stat} accessible accessibilityLabel={spoken} testID={testID}>
      <Card>{content}</Card>
    </View>
  );
}

/**
 * O Cartão de Estágio (UX-DR47, UX-DR48): o atual em azul com o número, o
 * concluído com ✓ em turquesa (os dois tocáveis, abrem do início) e o
 * bloqueado com cadeado a 60%, sem toque. O concluído com `optionalNext` (3.8)
 * ganha embaixo a linha "New activity · optional" e o TRY IT, que abre o player
 * nessa Atividade; fica fora do cartão, que é um toque só para o leitor de tela.
 */
function StageCard({
  number,
  stage,
  title,
  next,
  online,
  onOpen,
  onOptional,
}: {
  number: number;
  stage: DashboardStage;
  title: string;
  next: DashboardUnit['next'];
  online: boolean;
  onOpen: () => void;
  onOptional: (optional: DashboardNext) => void;
}) {
  const content = useMemo(
    () => (
      <View style={styles.stageRow}>
        <View
          style={[
            styles.block,
            stage.state === 'CURRENT' ? styles.blockCurrent : null,
            stage.state === 'COMPLETED' ? styles.blockDone : null,
            stage.state === 'LOCKED' ? styles.blockLocked : null,
          ]}
        >
          {stage.state === 'CURRENT' ? <Text style={styles.blockNumber}>{number}</Text> : null}
          {stage.state === 'COMPLETED' ? <Icon name="check" size={size.stateIcon} color={color.surface} /> : null}
          {stage.state === 'LOCKED' ? <Icon name="lock" size={size.stateIcon} color={color.muted} /> : null}
        </View>
        <View style={styles.stageText}>
          <Text style={styles.stageTitle}>{title}</Text>
          {next ? <Text style={styles.meta}>{nextLine(next.position, next.total)}</Text> : null}
        </View>
      </View>
    ),
    [stage.state, number, title, next],
  );
  const testID = `stage-card-${stage.stageKey}`;
  if (stage.state === 'LOCKED') {
    return (
      <View accessible accessibilityLabel={stageLabel(number, title, 'LOCKED')} style={styles.locked} testID={testID}>
        <Card>{content}</Card>
      </View>
    );
  }
  const card = (
    <Card
      tone={stage.state === 'CURRENT' ? 'selected' : 'neutral'}
      onPress={onOpen}
      disabled={!online}
      accessibilityLabel={stageLabel(number, title, stage.state)}
      testID={testID}
    >
      {content}
    </Card>
  );
  const optional = stage.state === 'COMPLETED' ? stage.optionalNext : undefined;
  if (!optional) return card;
  return (
    <View style={styles.stageGroup}>
      {card}
      <View style={styles.optionalRow} testID={`stage-optional-${stage.stageKey}`}>
        <Text style={[styles.meta, styles.optionalLine]}>{OPTIONAL_LINE}</Text>
        <Button
          label={OPTIONAL_TRY}
          variant="ghost"
          small
          disabled={!online}
          onPress={() => onOptional(optional)}
          accessibilityLabel={optionalLabel(number, title)}
          testID={`stage-optional-try-${stage.stageKey}`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1 },
  page: { flexGrow: 1 },
  stack: { gap: spacing[3] },
  // Computador (7.1): o conteúdo até 1100 (pela casca), o cartão azul e as duas colunas 2:1.
  desktopPage: { gap: layout.desktopGap },
  desktopBody: { gap: layout.desktopGap },
  hero: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    minHeight: layout.heroMin,
    backgroundColor: color.blue,
    borderRadius: rounded.xl,
    overflow: 'hidden',
  },
  heroText: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 360,
    justifyContent: 'center',
    paddingVertical: spacing[8],
    paddingHorizontal: layout.desktopMarginX,
    gap: spacing.half,
  },
  heroTitle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  heroGreeting: { ...HERO_GREETING, color: color.surface },
  heroScene: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 380,
    minHeight: layout.heroMin,
    justifyContent: 'flex-end',
    alignItems: 'center',
    overflow: 'hidden',
    borderTopLeftRadius: rounded.xl,
  },
  heroAlex: { pointerEvents: 'none' },
  // As colunas quebram como no mock: sem espaço para as duas, a da direita desce.
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: layout.desktopGap },
  main: { flexGrow: 2, flexShrink: 1, flexBasis: 480, minWidth: 0, gap: spacing[5] },
  aside: { flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0, gap: spacing[5] },
  // Duas colunas exatas: a metade da largura para cada cartão, o espaço entre eles no recuo.
  stageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -spacing[3] / 2,
    marginBottom: -spacing[3],
  },
  stageCell: { width: '50%', paddingHorizontal: spacing[3] / 2, paddingBottom: spacing[3] },
  latestEyebrow: { ...typography.eyebrow, color: color.goldText },
  header: {
    backgroundColor: color.blue,
    borderBottomLeftRadius: size.welcomeSheetRadius,
    borderBottomRightRadius: size.welcomeSheetRadius,
    paddingHorizontal: spacing.screenX,
    paddingTop: spacing[3],
    paddingBottom: spacing[6],
    gap: spacing[3],
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  headerText: { flex: 1, gap: spacing[1] },
  account: { width: size.touchMin, alignItems: 'center', justifyContent: 'center', marginTop: -spacing[2] },
  greeting: { ...typography.display, color: color.surface },
  subtitle: { ...typography.bodyStrong, color: color.surface },
  body: { paddingHorizontal: spacing.screenX, paddingTop: spacing[4], paddingBottom: spacing[4], gap: spacing[3] },
  unit: { gap: spacing[3] },
  unitTitle: { ...typography.title, color: color.ink },
  eyebrow: { ...typography.eyebrow, color: color.mutedStrong },
  body15: { ...typography.body, color: color.mutedStrong },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  stat: { flexBasis: '45%', flexGrow: 1 },
  statValue: { ...typography.title, color: color.ink },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  block: {
    width: STAGE_BLOCK,
    height: STAGE_BLOCK,
    borderRadius: size.xpChipRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockCurrent: { backgroundColor: color.blue },
  blockDone: { backgroundColor: color.teal },
  blockLocked: { backgroundColor: color.line },
  blockSoon: { backgroundColor: color.goldLt },
  blockNumber: { ...typography.title, fontFamily: fontFamily[900], color: color.surface },
  stageText: { flex: 1, gap: spacing[1] },
  stageTitle: { ...typography.item, color: color.ink },
  meta: { ...typography.meta, color: color.mutedStrong },
  locked: { opacity: LOCKED_OPACITY },
  stageGroup: { gap: spacing[2] },
  optionalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[2] },
  optionalLine: { flex: 1 },
  failure: { gap: spacing[3], paddingVertical: spacing[4] },
  failureText: { ...typography.bodyStrong, color: color.ink, textAlign: 'center' },
});
