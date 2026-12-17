import { useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '../api/client';
import { messageFor } from '../api/errors';
import { useLeave } from '../auth/FormFrame';
import { LockedBadgeArt, MediaImage } from '../media/registry';
import { RemoteMediaProvider } from '../media/remote';
import { reportReadFailure } from '../player/studentProgress';
import { Button, Card, useShellContentStyle } from '../ui';
import { color, spacing, typography } from '../ui/tokens';
import { badgeLabel, lockedBadgeLabel, useBadges, type BadgeCatalogEntry } from './badges';

// Copy da tela Badges (3.16, UX-DR161, UX-DR162). [ASSUMPTION: copy]
export const BADGES_TITLE = 'Badges';
export const BADGES_BACK = 'Back';
export const BADGES_LOADING = 'Loading your badges';
export const BADGES_RETRY = 'TRY AGAIN';
export const NO_BADGES = 'No badges yet.';
/** O Badge na tela Badges (DESIGN.md, Badge: 72 px na lista). */
export const BADGES_ART_SIZE = 72;

/** O catálogo da resposta, só as entradas bem formadas; fora do contrato, nenhuma. */
function catalogOf(data: { catalog?: unknown } | undefined): BadgeCatalogEntry[] | null {
  if (!data) return null;
  const list = data.catalog;
  return Array.isArray(list)
    ? list.filter((entry): entry is BadgeCatalogEntry => !!entry && typeof entry.badgeKey === 'string')
    : [];
}

/**
 * A tela Badges (3.16, FR-12, UX-DR161): o `catalog` de `GET
 * /students/me/badges` em grade, na ordem da API. Ganho: a arte de 72 dp, o
 * nome e o critério, lido como "<nome> badge. <critério>". Por ganhar: a
 * silhueta com cadeado, nome e critério em `muted`, lido "Locked: <nome>. <critério>"
 * (o estado nunca só pela cor). Carregando, falha (`messageFor` e TRY AGAIN;
 * vai ao Sentry, menos sem rede e o 401) e catálogo vazio. Voltar sai da tela.
 */
export function BadgesScreen() {
  const leave = useLeave();
  const { data, error, isPending, isFetching, refetch } = useBadges();
  useEffect(() => {
    if (error) reportReadFailure(error);
  }, [error]);
  const catalog = catalogOf(data);
  // No computador (7.1), o conteúdo centrado até 560 na casca; no celular, nada muda.
  const shell = useShellContentStyle();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']} testID="badges-screen">
      <ScrollView style={styles.grow} contentContainerStyle={[styles.content, shell]} testID="badges-scroll">
        <View style={styles.top}>
          <Button label={BADGES_BACK} variant="ghost" small onPress={leave} testID="badges-back" />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {BADGES_TITLE}
        </Text>
        {catalog ? (
          catalog.length === 0 ? (
            <Text style={styles.body} testID="badges-empty">
              {NO_BADGES}
            </Text>
          ) : (
            <RemoteMediaProvider media={[data?.media]}>
              <View style={styles.grid} testID="badges-grid">
                {catalog.map((entry) => (
                  <BadgeTile key={entry.badgeKey} entry={entry} />
                ))}
              </View>
            </RemoteMediaProvider>
          )
        ) : isPending && !error ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={color.blue} accessibilityLabel={BADGES_LOADING} />
          </View>
        ) : (
          <View style={styles.center}>
            <Text style={styles.error} accessibilityRole="alert" testID="badges-error">
              {messageFor(error instanceof ApiError ? error.code : undefined)}
            </Text>
            <Button
              label={BADGES_RETRY}
              onPress={() => void refetch()}
              busy={isFetching}
              fullWidth
              testID="badges-retry"
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Um Badge da grade: um elemento só para o leitor de tela (a arte com o rótulo);
 * o nome e o critério visíveis ficam fora dele, para não repetir.
 */
function BadgeTile({ entry }: { entry: BadgeCatalogEntry }) {
  const earned = entry.earned === true;
  return (
    <View style={styles.tile} testID={`badge-${entry.badgeKey}`}>
      <Card>
        <View style={styles.tileContent}>
          {earned ? (
            <MediaImage
              mediaKey={entry.mediaKey}
              alt={badgeLabel(entry)}
              size={BADGES_ART_SIZE}
              testID={`badge-art-${entry.badgeKey}`}
            />
          ) : (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={lockedBadgeLabel(entry)}
              style={styles.locked}
              testID={`badge-locked-${entry.badgeKey}`}
            >
              <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
                <LockedBadgeArt size={BADGES_ART_SIZE} />
              </View>
            </View>
          )}
          <View style={styles.tileText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={[styles.name, earned ? null : styles.mutedText]}>{entry.name}</Text>
            <Text style={[styles.criteria, earned ? null : styles.mutedText]}>{entry.criteria}</Text>
          </View>
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  grow: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: spacing[4],
    paddingHorizontal: spacing.screenX,
    paddingTop: spacing[4],
    paddingBottom: spacing[6],
  },
  top: { flexDirection: 'row' },
  title: { ...typography.h1, color: color.ink },
  body: { ...typography.body, color: color.mutedStrong },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[3] },
  error: { ...typography.bodyStrong, color: color.redDk, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.half },
  tile: { flexBasis: '45%', flexGrow: 1 },
  tileContent: { alignItems: 'center', gap: spacing[2] },
  locked: { width: BADGES_ART_SIZE, height: BADGES_ART_SIZE },
  tileText: { alignItems: 'center', gap: spacing[1] },
  name: { ...typography.item, color: color.ink, textAlign: 'center' },
  criteria: { ...typography.caption, color: color.mutedStrong, textAlign: 'center' },
  mutedText: { color: color.muted },
});
