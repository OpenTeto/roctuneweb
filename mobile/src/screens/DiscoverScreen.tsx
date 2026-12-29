import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";

import { useApp } from "../state/AppContext";
import type { CharacterCard } from "../lib/schema";
import {
  DISCOVER_CATALOG,
  DISCOVER_CATEGORIES,
  type DiscoverCategory,
  type DiscoverEntry,
} from "../lib/discover/catalog";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  Screen,
  ScreenHeader,
  SearchField,
  SkeletonRows,
} from "../ui";
import { CharacterDetailSheet } from "../components/CharacterDetailSheet";
import { colors, fontSize, radii, spacing, typography } from "../theme/tokens";

function castLine(entry: DiscoverEntry): string {
  return [entry.card.name, ...(entry.card.sideCharacters ?? []).map((s) => s.name)].join(" · ");
}

function findMatchingCard(
  existing: CharacterCard[],
  entry: DiscoverEntry,
): CharacterCard | undefined {
  const name = entry.card.name.trim().toLowerCase();
  const tagline = entry.card.tagline.trim().toLowerCase();
  return existing.find(
    (c) => c.name.trim().toLowerCase() === name && c.tagline.trim().toLowerCase() === tagline,
  );
}

/** Discover tab — port of web `DiscoverView`: spotlight, category pills, cards. */
export function DiscoverScreen() {
  const a = useApp();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<DiscoverCategory>("All");
  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [preview, setPreview] = useState<DiscoverEntry | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DISCOVER_CATALOG.filter((entry) => {
      if (category !== "All" && !entry.categories.includes(category)) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.card.name.toLowerCase().includes(q) ||
        entry.card.tagline.toLowerCase().includes(q) ||
        entry.card.tags.some((t) => t.toLowerCase().includes(q)) ||
        (entry.card.sideCharacters ?? []).some((s) => s.name.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  const spotlight = useMemo(
    () => (DISCOVER_CATALOG.length ? DISCOVER_CATALOG[spotlightIdx % DISCOVER_CATALOG.length] : null),
    [spotlightIdx],
  );

  const shuffle = useCallback(() => {
    if (DISCOVER_CATALOG.length <= 1) return;
    void Haptics.selectionAsync();
    setSpotlightIdx((prev) => {
      const next =
        (prev + 1 + Math.floor(Math.random() * (DISCOVER_CATALOG.length - 1))) %
        DISCOVER_CATALOG.length;
      return next;
    });
  }, []);

  const ensureCard = useCallback(
    async (entry: DiscoverEntry): Promise<CharacterCard> => {
      const existing = findMatchingCard(a.characters, entry);
      if (existing) return existing;
      const newId = await a.saveCharacter({ ...entry.card, isPublic: false });
      return (
        a.characters.find((c) => c.id === newId) ??
        ({
          ...entry.card,
          id: newId,
          isPublic: false,
          createdAt: 0,
          updatedAt: 0,
        } as CharacterCard)
      );
    },
    [a],
  );

  const start = useCallback(
    async (entry: DiscoverEntry) => {
      if (busyId) return;
      setBusyId(entry.id);
      setError(null);
      try {
        const character = await ensureCard(entry);
        const id = await a.startChat(character);
        router.push(`/chat/${id}`);
      } catch (e) {
        setError(String(e));
      } finally {
        setBusyId(null);
      }
    },
    [a, busyId, ensureCard],
  );

  const added = useCallback(
    (entry: DiscoverEntry) => Boolean(findMatchingCard(a.characters, entry)),
    [a.characters],
  );

  const previewCharacter = useMemo<CharacterCard | null>(() => {
    if (!preview) return null;
    return {
      ...preview.card,
      id: preview.id,
      createdAt: 0,
      updatedAt: 0,
    };
  }, [preview]);

  const showSpotlight = category === "All" && !query.trim() && spotlight;

  return (
    <Screen>
      <ScreenHeader
        title="Discover"
        subtitle="Ready-to-play characters & group scenes. Pick one and start chatting."
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Shuffle featured pick"
        onPress={shuffle}
        style={styles.shuffle}
      >
        <Ionicons name="shuffle" size={15} color={colors.accent} />
        <Text style={styles.shuffleText}>Shuffle</Text>
      </Pressable>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search characters or tags…"
        testID="discover-search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
        {DISCOVER_CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setCategory(cat)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>{cat}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {error && <ErrorNotice message={error} testID="discover-error" retryLabel="Dismiss" onRetry={() => setError(null)} />}
      {!a.dataReady ? (
        <SkeletonRows count={4} />
      ) : (
        <>
          {showSpotlight ? (
            <Card style={styles.spotlight}>
              <View style={styles.spotlightHead}>
                <Avatar character={spotlight.card} size="lg" />
                <View style={styles.flex}>
                  <Text style={styles.featured}>FEATURED PICK</Text>
                  <Text style={styles.spotlightTitle}>{spotlight.title}</Text>
                  <Text style={styles.cast}>{castLine(spotlight)}</Text>
                </View>
              </View>
              <Text style={styles.tagline}>{spotlight.card.tagline}</Text>
              <View style={styles.spotlightActions}>
                <Button title="Preview" kind="secondary" onPress={() => setPreview(spotlight)} />
                <Button
                  title={busyId === spotlight.id ? "Starting…" : "Start chat"}
                  busy={busyId === spotlight.id}
                  onPress={() => void start(spotlight)}
                />
              </View>
            </Card>
          ) : null}
          {filtered.length === 0 ? (
            <EmptyState
              title="No matches found"
              detail="Try a different category or clear your search."
              icon="search-outline"
              action={
                <Button
                  title="Clear search"
                  kind="secondary"
                  onPress={() => {
                    setQuery("");
                    setCategory("All");
                  }}
                />
              }
            />
          ) : (
            filtered.map((entry) => {
              const sideCount = entry.card.sideCharacters?.length ?? 0;
              return (
                <Card key={entry.id} style={styles.entryCard}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Preview ${entry.title}`}
                    onPress={() => setPreview(entry)}
                    style={styles.entryMain}
                  >
                    <Avatar character={entry.card} size="md" />
                    <View style={styles.flex}>
                      <View style={styles.entryTitleLine}>
                        <Text numberOfLines={1} style={styles.entryTitle}>
                          {entry.title}
                        </Text>
                        <Text style={styles.kind}>{sideCount > 0 ? "GROUP" : "SOLO"}</Text>
                      </View>
                      <Text numberOfLines={1} style={styles.cast}>
                        {castLine(entry)}
                      </Text>
                      <Text numberOfLines={2} style={styles.entryTagline}>
                        {entry.card.tagline}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={styles.chips}>
                    {sideCount > 0 && (
                      <View style={styles.sideChip}>
                        <Ionicons name="people" size={12} color={colors.accentTint} />
                        <Text style={styles.sideChipText}>+{sideCount} side</Text>
                      </View>
                    )}
                    {entry.card.tags.slice(0, 3).map((tag) => (
                      <View key={tag} style={styles.tagChip}>
                        <Text style={styles.tagChipText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={styles.entryFooter}>
                    <Button
                      title={added(entry) ? "Added" : "Add"}
                      kind="secondary"
                      disabled={busyId !== null}
                      onPress={() => {
                        void ensureCard(entry)
                          .then(() => setError(null))
                          .catch((e) => setError(String(e)));
                      }}
                    />
                    <View style={styles.flex}>
                      <Button
                        title="Start chat"
                        busy={busyId === entry.id}
                        disabled={busyId !== null && busyId !== entry.id}
                        onPress={() => void start(entry)}
                      />
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </>
      )}
      {busyId !== null && (
        <ActivityIndicator size="small" color={colors.accent} style={styles.busy} />
      )}
      <CharacterDetailSheet
        visible={preview !== null}
        character={previewCharacter}
        onClose={() => setPreview(null)}
        onStartChat={() => {
          if (preview) void start(preview);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shuffle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian800,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
  },
  shuffleText: { color: colors.white, fontFamily: typography.sansMedium, fontSize: 13 },
  pillRow: { gap: 6, paddingVertical: 2 },
  pill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian800,
    alignItems: "center",
    justifyContent: "center",
  },
  pillActive: { backgroundColor: colors.frost },
  pillText: { color: colors.alabaster250, fontFamily: typography.sansMedium, fontSize: 12.5 },
  pillTextActive: { color: colors.tabBar },
  spotlight: {
    borderRadius: radii.cardLarge,
    borderColor: colors.hairlineStrong,
    gap: spacing.md,
    padding: spacing.xl,
  },
  spotlightHead: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  featured: {
    color: colors.accent,
    fontFamily: typography.sansSemiBold,
    fontSize: fontSize.caption,
    letterSpacing: 0.55,
    marginBottom: 4,
  },
  spotlightTitle: {
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  cast: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 11.5,
    marginTop: 2,
  },
  tagline: {
    color: colors.alabaster200,
    fontFamily: typography.sans,
    fontSize: 13.5,
    lineHeight: 20,
  },
  spotlightActions: { flexDirection: "row", gap: spacing.sm, justifyContent: "flex-end" },
  entryCard: { gap: spacing.md, padding: spacing.lg },
  entryMain: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  entryTitleLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  entryTitle: {
    flex: 1,
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 15,
  },
  kind: {
    color: colors.alabaster400,
    fontFamily: typography.sansMedium,
    fontSize: 10.5,
    letterSpacing: 0.4,
  },
  entryTagline: {
    color: colors.alabaster300,
    fontFamily: typography.sans,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 4,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  sideChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.accent + "26",
  },
  sideChipText: { color: colors.accentTint, fontFamily: typography.sansMedium, fontSize: 11 },
  tagChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
  },
  tagChipText: { color: colors.alabaster250, fontFamily: typography.sans, fontSize: 11 },
  entryFooter: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  busy: { marginVertical: spacing.sm },
});
