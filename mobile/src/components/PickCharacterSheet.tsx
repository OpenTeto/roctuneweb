import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useApp } from "../state/AppContext";
import { Avatar, Button, EmptyState, ErrorNotice, Input } from "../ui";
import { colors, radii, spacing, typography } from "../theme/tokens";
import type { CharacterCard } from "../lib/schema";

export interface PickCharacterSheetProps {
  visible: boolean;
  onClose: () => void;
  onStarted: (chatId: string) => void;
  onBrowseCharacters?: () => void;
}

/**
 * Bottom-sheet character picker for starting a new conversation.
 * Calls `startChat` in AppContext and invokes `onStarted(chatId)`.
 */
export function PickCharacterSheet({
  visible,
  onClose,
  onStarted,
  onBrowseCharacters,
}: PickCharacterSheetProps) {
  const { myCharacters, publicCharacters, startChat } = useApp();
  const [query, setQuery] = useState("");
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery("");
      setStartingId(null);
      setError(null);
    }
  }, [visible]);

  const allCharacters = useMemo(() => {
    const seen = new Set<string>();
    const list: CharacterCard[] = [];
    for (const c of myCharacters) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        list.push(c);
      }
    }
    for (const c of publicCharacters) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        list.push(c);
      }
    }
    return list;
  }, [myCharacters, publicCharacters]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allCharacters;
    return allCharacters.filter((c) =>
      `${c.name} ${c.tagline} ${c.tags.join(" ")}`.toLowerCase().includes(needle)
    );
  }, [allCharacters, query]);

  async function handlePick(character: CharacterCard) {
    if (startingId) return;
    void Haptics.selectionAsync();
    setError(null);
    setStartingId(character.id);
    try {
      const chatId = await startChat(character);
      onClose();
      onStarted(chatId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start chat.");
    } finally {
      setStartingId(null);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!startingId) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={st.scrim}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!startingId) onClose();
          }}
        />
        <View style={st.sheet}>
          <View style={st.handle} />
          <View style={st.header}>
            <View style={{ flex: 1 }}>
              <Text style={st.title}>New chat</Text>
              <Text style={st.subtitle}>Pick a character to begin.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={startingId !== null}
              onPress={onClose}
              hitSlop={8}
            >
              <Text style={st.cancelText}>Cancel</Text>
            </Pressable>
          </View>

          {error ? <ErrorNotice message={error} /> : null}

          {allCharacters.length > 0 ? (
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder="Search characters"
              autoCorrect={false}
            />
          ) : null}

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={st.list}
            renderItem={({ item }) => {
              const busy = startingId === item.id;
              return (
                <Pressable
                  accessibilityRole="button"
                  disabled={startingId !== null}
                  onPress={() => void handlePick(item)}
                  style={({ pressed }) => [
                    st.row,
                    pressed && { backgroundColor: colors.obsidian700 },
                    startingId !== null && !busy && { opacity: 0.5 },
                  ]}
                >
                  <Avatar character={item} size="md" />
                  <View style={{ flex: 1 }}>
                    <Text style={st.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={st.tagline} numberOfLines={1}>
                      {item.tagline || item.personality || item.cardType}
                    </Text>
                  </View>
                  {busy ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={20}
                      color={colors.accent}
                    />
                  )}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <EmptyState
                title={
                  allCharacters.length === 0
                    ? "No characters yet"
                    : "No matching characters"
                }
                detail={
                  allCharacters.length === 0
                    ? "Create a character or explore Discover first."
                    : "Try a different search term."
                }
                action={
                  allCharacters.length === 0 && onBrowseCharacters ? (
                    <Button
                      title="Go to Characters"
                      onPress={() => {
                        onClose();
                        onBrowseCharacters();
                      }}
                    />
                  ) : undefined
                }
              />
            }
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: colors.scrim,
  },
  sheet: {
    maxHeight: "82%",
    backgroundColor: colors.obsidian800,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian500,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  title: {
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 20,
  },
  subtitle: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 12,
    marginTop: 2,
  },
  cancelText: {
    color: colors.accent,
    fontFamily: typography.sansSemiBold,
    fontSize: 14,
  },
  list: {
    paddingBottom: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.row,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  name: {
    color: colors.white,
    fontFamily: typography.sansSemiBold,
    fontSize: 15,
  },
  tagline: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 12,
    marginTop: 2,
  },
});
