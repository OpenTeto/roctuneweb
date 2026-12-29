import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";

import { useApp } from "../state/AppContext";
import type { CharacterCard, ChatSession } from "../lib/schema";
import { formatRelativeTime } from "../lib/time";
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
import { TextPromptModal } from "../components/TextPromptModal";
import { PickCharacterSheet } from "../components/PickCharacterSheet";
import {
  confirmDeleteChat,
  showChatTitleActions,
} from "../components/chat/chatActions";
import { colors, radii, spacing, typography } from "../theme/tokens";

/**
 * Messages tab — port of web `ChatsView` (all chats) with the sidebar row
 * anatomy: avatar, title + relative timestamp, preview line, and per-chat
 * rename/delete actions. Rename uses the shared `TextPromptModal`; delete uses
 * the shared `confirmDeleteChat` used by the chat header.
 */
export function ChatsScreen() {
  const a = useApp();
  const [q, setQ] = useState("");
  const [charFilter, setCharFilter] = useState<string>("ALL");
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const characterById = useMemo(() => {
    const map = new Map<string, CharacterCard>();
    for (const c of a.characters) map.set(c.id, c);
    return map;
  }, [a.characters]);

  const filterCharacters = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of a.chats) {
      if (!seen.has(c.characterId)) {
        seen.set(c.characterId, c.characterName || characterById.get(c.characterId)?.name || "Character");
      }
    }
    return Array.from(seen, ([id, name]) => ({ id, name }));
  }, [a.chats, characterById]);

  const filteredChats = useMemo(() => {
    const query = q.trim().toLowerCase();
    return a.chats.filter((c) => {
      if (charFilter !== "ALL" && c.characterId !== charFilter) return false;
      if (!query) return true;
      return `${c.title} ${c.characterName} ${c.lastMessagePreview}`
        .toLowerCase()
        .includes(query);
    });
  }, [a.chats, charFilter, q]);

  const removeChat = useCallback(
    (chat: ChatSession) => {
      confirmDeleteChat({
        title: chat.title,
        onDelete: () => {
          setError(null);
          void a.deleteChats([chat.id]).catch((e) => setError(String(e)));
        },
      });
    },
    [a],
  );

  const renderChatRow = useCallback(
    (c: ChatSession) => {
      const char = characterById.get(c.characterId);
      return (
        <View key={c.id} style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open chat ${c.title}`}
            onPress={() => router.push(`/chat/${c.id}`)}
            onLongPress={() =>
              showChatTitleActions({
                title: c.title,
                onRename: () => setRenaming({ id: c.id, title: c.title }),
                onDelete: () => removeChat(c),
              })
            }
            style={styles.rowMain}
          >
            {char ? (
              <Avatar character={char} size="sm" />
            ) : (
              <Avatar
                character={{
                  name: c.characterName || "Character",
                  avatarType: "INITIALS",
                  avatarValue: "",
                  avatarColorHex: colors.alabaster400,
                }}
                size="sm"
              />
            )}
            <View style={styles.rowText}>
              <View style={styles.rowTitleLine}>
                <Text numberOfLines={1} style={styles.rowTitle}>
                  {c.title}
                </Text>
                <Text style={styles.rowTime}>{formatRelativeTime(c.updatedAt)}</Text>
              </View>
              <Text numberOfLines={1} style={styles.rowSnippet}>
                {c.lastMessagePreview || c.characterName || "No messages yet"}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Rename ${c.title}`}
            hitSlop={6}
            onPress={() => setRenaming({ id: c.id, title: c.title })}
            style={styles.rowAction}
          >
            <Ionicons name="pencil-outline" size={17} color={colors.alabaster400} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${c.title}`}
            hitSlop={6}
            onPress={() => removeChat(c)}
            style={styles.rowAction}
          >
            <Ionicons name="trash-outline" size={17} color={colors.alabaster400} />
          </Pressable>
        </View>
      );
    },
    [characterById, removeChat],
  );

  return (
    <Screen>
      <ScreenHeader
        title={`Messages (${a.chats.length})`}
        subtitle="Open an existing conversation, rename it, or start a fresh session"
        action="New chat"
        onAction={() => setPicking(true)}
      />
      <SearchField
        value={q}
        onChangeText={setQ}
        placeholder="Search chats…"
        testID="chats-search"
      />
      {filterCharacters.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {[{ id: "ALL", name: "All characters" }, ...filterCharacters].map((f) => {
            const active = charFilter === f.id;
            return (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setCharFilter(f.id)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {f.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {error && (
        <ErrorNotice
          message={error}
          testID="chats-error"
          onRetry={() => setError(null)}
          retryLabel="Dismiss"
        />
      )}
      {!a.dataReady ? (
        <Card>
          <SkeletonRows />
        </Card>
      ) : a.syncError ? (
        <ErrorNotice message={a.syncError} onRetry={a.retrySync} testID="data-load-error" />
      ) : filteredChats.length === 0 ? (
        a.chats.length === 0 ? (
          <EmptyState
            title="No chats yet"
            detail="Pick a character and start a conversation — it will show up here."
            icon="chatbubbles-outline"
            action={<Button title="New chat" onPress={() => setPicking(true)} />}
          />
        ) : (
          <Card>
            <EmptyState
              title="No chats match your search"
              detail="Try a different search or clear the character filter."
              icon="search-outline"
              action={
                <Button
                  title="Clear filters"
                  kind="secondary"
                  onPress={() => {
                    setQ("");
                    setCharFilter("ALL");
                  }}
                />
              }
            />
          </Card>
        )
      ) : (
        <Card style={styles.listCard}>{filteredChats.map(renderChatRow)}</Card>
      )}
      <PickCharacterSheet
        visible={picking}
        onClose={() => setPicking(false)}
        onStarted={(chatId) => router.push(`/chat/${chatId}`)}
        onBrowseCharacters={() => router.push("/(tabs)/characters")}
      />
      <TextPromptModal
        visible={renaming !== null}
        title="Rename chat"
        placeholder="Conversation title"
        initialValue={renaming?.title ?? ""}
        confirmLabel="Rename"
        onCancel={() => setRenaming(null)}
        onConfirm={async (next) => {
          if (!renaming) return;
          const clean = next.trim();
          setRenaming(null);
          if (!clean || clean === renaming.title) return;
          try {
            await a.renameChat(renaming.id, clean);
          } catch (e) {
            setError(String(e));
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listCard: { paddingVertical: spacing.xs, paddingHorizontal: spacing.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 62,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  rowTitle: {
    flex: 1,
    color: colors.white,
    fontFamily: typography.sansMedium,
    fontSize: 14,
  },
  rowTime: {
    color: colors.alabaster400,
    fontFamily: typography.mono,
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  rowSnippet: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 12,
    marginTop: 2,
  },
  rowAction: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    minWidth: 36,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  filterRow: { gap: spacing.sm, paddingVertical: 2 },
  filterPill: {
    height: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian800,
    alignItems: "center",
    justifyContent: "center",
  },
  filterPillActive: { backgroundColor: colors.frost },
  filterText: { color: colors.alabaster300, fontFamily: typography.sansMedium, fontSize: 12.5 },
  filterTextActive: { color: colors.tabBar },
});
