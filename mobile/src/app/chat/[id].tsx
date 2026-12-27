import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Text, View, FlatList } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../../state/AppContext";
import { Input, Button, Avatar, AppText, ErrorNotice } from "../../ui";
import { colors, typography } from "../../theme/tokens";
import { fetchMessagePage, subscribeMessages, appendMessage, applyMemorySyncBatch, subscribeChatMemories } from "../../lib/schema";
import type { ChatMessage, ChatMemory } from "../../lib/schema";
import { buildPromptMessages, DEFAULT_SAMPLERS, normalizeRoleplayAsterisks } from "../../lib/llm/config";
import { fetchWithAppwriteAuth, fetchWithAppwriteAuthStream } from "../../lib/appwrite/client";
import { consumeChatSSE } from "../../lib/llm/sse";
import { InspectorSheet } from "../../components/InspectorSheet";

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = useApp();
  const chat = a.chats.find((c) => c.id === id);
  const character = a.characters.find((c) => c.id === chat?.characterId);
  const [rows, setRows] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<ChatMemory[]>([]);
  const [draft, setDraft] = useState("");
  const [stream, setStream] = useState("");
  const [busy, setBusy] = useState(false);
  const [inspector, setInspector] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id || !a.user) return;
    let live = true;
    void fetchMessagePage(a.user.uid, id, { limit: 100 }).then((p) => live && setRows(p.messages)).catch((e) => setError(String(e)));
    const unsub = subscribeMessages(a.user.uid, id, setRows, (e) => setError(e.message));
    const unsubMem = subscribeChatMemories(a.user.uid, id, setMemories, (e) => setError(e.message));
    return () => { live = false; unsub(); unsubMem(); };
  }, [id, a.user?.uid]);
  const userMessages = useMemo(() => rows.map((m) => ({ role: m.role, content: m.swipes[m.activeSwipeIndex] || m.swipes[0] || "" })), [rows]);

  async function syncMemory() {
    if (!a.user || !chat || !character) throw new Error("Chat is unavailable.");
    const persona = a.activePersona;
    const response = await fetchWithAppwriteAuth("/api/llm/sync-memory", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: userMessages.slice(-12), characterName: character.name, userName: persona?.name || "User", knownProfile: [character.personality, character.backstory, persona?.description].filter(Boolean).join("\n"), memorySummary: chat.memorySummary, existingMemories: memories, currentLiveState: chat.liveState, allowPinnedMutations: true }),
    });
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body?.error || `Memory sync failed (${response.status})`); }
    const data = await response.json();
    await applyMemorySyncBatch(a.user.uid, chat.id, { liveState: data.liveState ? (typeof data.liveState === "string" ? data.liveState : JSON.stringify(data.liveState)) : undefined, pinnedAdd: Array.isArray(data.pinnedAdd) ? data.pinnedAdd : [], pinnedReplace: Array.isArray(data.pinnedReplace) ? data.pinnedReplace : [], existingMemories: memories });
  }
  async function send() {
    const text = draft.trim();
    if (!text || busy || !a.user || !chat || !character) return;
    setError(null); setDraft(""); setBusy(true);
    try {
      const next = [...userMessages, { role: "USER" as const, content: text }];
      await appendMessage(a.user.uid, chat.id, { role: "USER", content: text, orderIndex: (rows.at(-1)?.orderIndex ?? -1) + 1 });
      const samplers = chat.useSamplerOverride ? { ...(a.activePreset || DEFAULT_SAMPLERS), temperature: chat.temperatureOverride, topP: chat.topPOverride, minP: chat.minPOverride, repetitionPenalty: chat.repetitionPenaltyOverride, maxTokens: chat.maxTokensOverride } : a.activePreset || DEFAULT_SAMPLERS;
      const prompt = buildPromptMessages({ writingStyle: a.settings?.writingStyle || "GROUNDED_MODERN", styleOverride: chat.styleOverride, customSystemPrompt: a.settings?.customSystemPrompt || "", character, persona: a.activePersona ? { name: a.activePersona.name, description: a.activePersona.description } : null, memorySummary: chat.memorySummary, pinnedMemories: memories.map((m) => m.text), liveState: chat.liveState, authorsNote: chat.authorsNote, messages: next, samplers });
      const res = await fetchWithAppwriteAuthStream("/api/llm/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: prompt.messages, samplers }) });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data?.error || `Server returned ${res.status}`); }
      a.applyQuotaHeaders(res.headers);
      const result = await consumeChatSSE(res, (acc) => setStream(normalizeRoleplayAsterisks(acc, { isStreaming: true })));
      const answer = normalizeRoleplayAsterisks(result.content);
      await appendMessage(a.user.uid, chat.id, { role: "ASSISTANT", content: answer, orderIndex: (rows.at(-1)?.orderIndex ?? -1) + 2 });
      setStream("");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  if (!chat || !character) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12, backgroundColor: colors.black }}><Text style={{ color: colors.alabaster200 }}>This chat is unavailable.</Text><Button title="Back to chats" onPress={() => router.back()} /></View>;
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.black }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
    <View style={{ flex: 1, paddingTop: 8 }}>
      <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 12, borderBottomColor: colors.hairline, borderBottomWidth: .5 }}><Ionicons name="chevron-back" size={25} color={colors.accent} onPress={() => router.back()} /><Avatar character={character} size="sm" /><View style={{ flex: 1 }}><Text style={{ color: colors.white, fontFamily: typography.sansSemiBold }}>{chat.title}</Text><Text style={{ color: colors.alabaster400, fontSize: 11 }}>{character.name}</Text></View><Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11 }}>{a.tierSnapshot.remaining === null ? "∞" : a.tierSnapshot.remaining}</Text><Ionicons name="options-outline" size={22} color={colors.accent} onPress={() => setInspector(true)} /></View>
      {error && <ErrorNotice message={error} />}
      <FlatList data={rows} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16, gap: 12 }} renderItem={({ item }) => <View style={{ alignSelf: item.role === "USER" ? "flex-end" : "flex-start", maxWidth: "88%", backgroundColor: item.role === "USER" ? colors.userBubble : colors.assistantBubble, borderRadius: 18, padding: 13 }}><AppText variant={item.role === "ASSISTANT" ? "prose" : "body"}>{normalizeRoleplayAsterisks(item.swipes[item.activeSwipeIndex] || item.swipes[0] || "")}</AppText></View>} />
      {!!stream && <View style={{ marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", maxWidth: "88%", backgroundColor: colors.assistantBubble, borderRadius: 18, padding: 13 }}><AppText variant="prose">{stream}</AppText><ActivityIndicator size="small" color={colors.accent} /></View>}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopColor: colors.hairline, borderTopWidth: .5 }}><Input value={draft} onChangeText={setDraft} placeholder="Write a message…" multiline style={{ flex: 1, maxHeight: 130 }} onSubmitEditing={() => void send()} /><Button title={busy ? "…" : "Send"} disabled={!draft.trim() || busy} onPress={() => void send()} /></View>
    </View>
    <InspectorSheet visible={inspector} onClose={() => setInspector(false)} chat={chat} character={character} messages={userMessages} onSync={syncMemory} />
  </KeyboardAvoidingView>;
}
