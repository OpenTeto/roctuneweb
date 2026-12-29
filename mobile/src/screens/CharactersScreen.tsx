import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useApp } from "../state/AppContext";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  Screen,
  ScreenHeader,
  SearchField,
  Spinner,
} from "../ui";
import { CharacterEditorSheet } from "../components/CharacterEditorSheet";
import { CharacterDetailSheet } from "../components/CharacterDetailSheet";
import { fetchWithAppwriteAuth } from "../lib/appwrite/client";
import { reportClientError } from "../lib/errors";
import { deleteCharacterCard, type CharacterCard, type CharacterCardInput } from "../lib/schema";
import { colors, radii, spacing, typography } from "../theme/tokens";

/**
 * Characters tab — port of web `StudioView.tsx` roster anatomy:
 * `Characters (N)` header with subtitle + New card action, the quick
 * generate strip ("Describe a character and story premise to draft…" →
 * Generate & review → `/api/llm/generate` → editor prefilled with the draft),
 * search field, and rows with avatar, name, tagline (falls back to scenario)
 * and tag chips. Tap opens the shared detail sheet; the pencil (and the
 * detail sheet's Edit character action) opens the full character editor,
 * matching web's CardEditorModal.
 */
export function CharactersScreen() {
  const a = useApp();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CharacterCard | null>(null);
  const [quickIdea, setQuickIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<CharacterCardInput> | null>(null);
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<CharacterCard | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return a.myCharacters;
    return a.myCharacters.filter((c) => {
      const haystack = [c.name, c.tagline, c.scenario, c.cardType, ...c.tags]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [a.myCharacters, search]);

  const openCreate = () => {
    setDraft(null);
    setEditing(null);
    setCreating(true);
  };

  const openEdit = (c: CharacterCard) => {
    setDraft(null);
    setEditing(c);
    setDetail(null);
  };

  const handleQuickGenerate = async () => {
    const idea = quickIdea.trim();
    if (!idea || generating) return;
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardType: "CHARACTER", idea }),
      });
      const data = (await res.json()) as {
        error?: string;
        card?: Partial<CharacterCardInput>;
      };
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      if (data?.card) {
        setEditing(null);
        setDraft(data.card);
        setCreating(true);
        setQuickIdea("");
      }
    } catch (err) {
      setGenError(reportClientError("NOR-302", err));
    } finally {
      setGenerating(false);
    }
  };

  const confirmDelete = (c: CharacterCard) => {
    Alert.alert(
      `Delete "${c.name}"?`,
      "This removes the character from all your devices and cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            void deleteCharacterCard(c.id);
          },
        },
      ]
    );
  };

  const startChat = (c: CharacterCard) => {
    void a.startChat(c).then((id) => router.push(`/chat/${id}`));
  };

  return (
    <Screen>
      <ScreenHeader
        title={`Characters (${a.myCharacters.length})`}
        subtitle="Shared across all accounts · Generate from a short prompt or open a card to edit and start a chat"
        action="New card"
        onAction={openCreate}
      />

      {/* Quick generate strip — web StudioView header form */}
      <View style={st.quickWrap}>
        <View style={st.quickField}>
        <Ionicons name="sparkles-outline" size={15} color={colors.accent} style={st.quickIcon} />
        <TextInput
          testID="characters-quick-idea"
          accessibilityLabel="Generate character and story from prompt"
          value={quickIdea}
          onChangeText={setQuickIdea}
          placeholder="Describe a character and story premise to draft…"
          placeholderTextColor={colors.alabaster400}
          style={st.quickInput}
          editable={!generating}
          returnKeyType="send"
          onSubmitEditing={() => void handleQuickGenerate()}
        />
        <Pressable
          testID="characters-quick-generate"
          accessibilityRole="button"
          accessibilityLabel="Generate & review"
          disabled={generating || !quickIdea.trim()}
          onPress={() => void handleQuickGenerate()}
          style={[
            st.quickBtn,
            (generating || !quickIdea.trim()) && st.quickBtnDisabled,
          ]}
        >
          {generating ? (
            <ActivityIndicator size="small" color={colors.alabaster300} />
          ) : (
            <Ionicons name="arrow-up" size={17} color={colors.white} />
          )}
        </Pressable>
        </View>
      </View>
      {genError ? <ErrorNotice message={genError} /> : null}

      {!a.dataReady ? (
        <Spinner />
      ) : a.syncError ? (
        <ErrorNotice message={a.syncError} onRetry={a.retrySync} testID="data-load-error" />
      ) : null}

      {a.dataReady && a.myCharacters.length > 0 ? (
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder="Search…"
          testID="characters-search"
        />
      ) : null}

      {!a.myCharacters.length && a.dataReady ? (
        <EmptyState
          title="No characters yet"
          detail="Write a premise above to draft one with AI, or click New card to create one manually."
          action={<Button title="New card" onPress={openCreate} />}
        />
      ) : null}

      {a.myCharacters.length > 0 && filtered.length === 0 ? (
        <Card style={{ paddingVertical: 20 }}>
          <Text style={st.noMatches}>No matches</Text>
        </Card>
      ) : null}

      {filtered.length > 0 ? (
        <Card style={{ padding: 0 }}>
          {filtered.map((c, idx) => (
            <Pressable
              key={c.id}
              testID={`char-card-${c.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}, ${c.tagline || c.cardType}`}
              onPress={() => setDetail(c)}
              style={[
                st.row,
                idx === filtered.length - 1 && { borderBottomWidth: 0 },
              ]}
            >
              <Avatar character={c} size="sm" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.name} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={st.tagline} numberOfLines={1}>
                  {c.tagline || c.scenario || "No tagline"}
                </Text>
                {c.tags.length > 0 ? (
                  <View style={st.tags}>
                    {c.tags.map((tag) => (
                      <View key={tag} style={st.tagChip}>
                        <Text style={st.tagText} numberOfLines={1}>
                          {tag}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
              <Pressable
                testID={`char-edit-${c.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${c.name}`}
                hitSlop={8}
                onPress={() => openEdit(c)}
                style={st.iconBtn}
              >
                <Ionicons name="pencil-outline" size={18} color={colors.alabaster200} />
              </Pressable>
              <Pressable
                testID={`char-start-chat-${c.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Start chat with ${c.name}`}
                hitSlop={8}
                onPress={() => startChat(c)}
                style={st.iconBtn}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.accent} />
              </Pressable>
              <Pressable
                testID={`char-delete-${c.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${c.name}`}
                hitSlop={8}
                onPress={() => confirmDelete(c)}
                style={st.iconBtn}
              >
                <Ionicons name="trash-outline" size={19} color={colors.danger} />
              </Pressable>
            </Pressable>
          ))}
        </Card>
      ) : null}

      <CharacterEditorSheet
        visible={creating}
        initialDraft={draft}
        onClose={() => {
          setCreating(false);
          setDraft(null);
        }}
      />
      <CharacterEditorSheet
        visible={!!editing}
        initialCard={editing}
        onClose={() => setEditing(null)}
      />
      <CharacterDetailSheet
        visible={!!detail}
        character={detail}
        onClose={() => setDetail(null)}
        onStartChat={() => {
          if (detail) startChat(detail);
        }}
        onEdit={() => {
          if (detail) openEdit(detail);
        }}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  quickWrap: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.obsidian850,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    padding: 5,
  },
  quickField: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingLeft: spacing.sm,
  },
  quickIcon: { marginRight: 0 },
  quickInput: {
    flex: 1,
    minWidth: 0,
    color: colors.white,
    fontFamily: typography.sans,
    fontSize: 14,
    paddingVertical: 8,
  },
  quickBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  quickBtnDisabled: { backgroundColor: colors.obsidian700 },
  noMatches: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 12,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(56,56,58,0.6)",
  },
  name: { color: colors.white, fontFamily: typography.sansMedium, fontSize: 14 },
  tagline: { color: colors.alabaster400, fontFamily: typography.sans, fontSize: 12 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  tagChip: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
  },
  tagText: { color: colors.alabaster200, fontFamily: typography.sans, fontSize: 11 },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
});
