import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Text, View, FlatList } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../../state/AppContext";
import { Input, Button, Avatar, AppText, ErrorNotice } from "../../ui";
import { colors, typography } from "../../theme/tokens";
import { fetchMessagePage, subscribeMessages, appendMessage, applyMemorySyncBatch, subscribeChatMemories, addChatMemory, deleteChatMemory } from "../../lib/schema";
import type { ChatMessage, ChatMemory } from "../../lib/schema";
import { buildPromptMessages, DEFAULT_SAMPLERS, normalizeRoleplayAsterisks } from "../../lib/llm/config";
import { fetchWithAppwriteAuth, fetchWithAppwriteAuthStream } from "../../lib/appwrite/client";
import { consumeChatSSE } from "../../lib/llm/sse";
import { InspectorSheet } from "../../components/InspectorSheet";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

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
  const userUid = a.user?.uid;
  const chatId = chat?.id;
  useEffect(() => {
    if (!id || !userUid) return;
    let live = true;
    void fetchMessagePage(userUid, id, { limit: 100 }).then((p) => live && setRows(p.messages)).catch((e) => setError(String(e)));
    const unsub = subscribeMessages(userUid, id, setRows, (e) => setError(e.message));
    const unsubMem = subscribeChatMemories(userUid, id, setMemories, (e) => setError(e.message));
    return () => { live = false; unsub(); unsubMem(); };
  }, [id, userUid]);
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
  async function sendMessage(text: string, queueOnFailure = true) {
    if (!text || busy || !a.user || !chat || !character) return;
    if (!a.online) {
      if (queueOnFailure) {
        const key = `norys.outgoing.${a.user.uid}`;
        const queued = JSON.parse(await AsyncStorage.getItem(key) || "[]") as Array<{ chatId: string; text: string }>;
        queued.push({ chatId: chat.id, text });
        await AsyncStorage.setItem(key, JSON.stringify(queued));
        setError("You're offline. Message queued and will retry when connection returns.");
      }
      return;
    }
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
    } catch (e) {
      if (queueOnFailure && !a.online && a.user) {
        const key = `norys.outgoing.${a.user.uid}`;
        const queued = JSON.parse(await AsyncStorage.getItem(key) || "[]") as Array<{ chatId: string; text: string }>;
        queued.push({ chatId: chat.id, text });
        await AsyncStorage.setItem(key, JSON.stringify(queued));
        setError("Connection dropped. Message queued for retry.");
      } else setError(e instanceof Error ? e.message : String(e));
    }
    finally { setBusy(false); }
  }
  async function send() { const text = draft.trim(); if (!text || busy) return; setDraft(""); await sendMessage(text); }
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  useEffect(() => {
    if (!a.online || !userUid || !chatId || busy) return;
    let cancelled = false;
    const key = `norys.outgoing.${userUid}`;
    void (async () => {
      const queued = JSON.parse(await AsyncStorage.getItem(key) || "[]") as Array<{ chatId: string; text: string }>;
      const index = queued.findIndex((item) => item.chatId === chatId);
      if (cancelled || index < 0) return;
      const [item] = queued.splice(index, 1);
      await AsyncStorage.setItem(key, JSON.stringify(queued));
      await sendMessageRef.current(item.text, true);
    })().catch((e) => setError(`Queued retry failed: ${String(e)}`));
    return () => { cancelled = true; };
  }, [a.online, userUid, chatId, busy]);
  async function exportChat(format: "txt" | "html") {
    if (!chat || !character) return;
    const lines = rows.map((m) => `${m.role === "USER" ? a.activePersona?.name || "User" : character.name}\n${m.swipes[m.activeSwipeIndex] || m.swipes[0] || ""}`).join("\n\n");
    const safeTitle = chat.title.replace(/[^a-z0-9-]+/gi, "-").slice(0, 60) || "chat";
    const html = `<!doctype html><meta charset="utf-8"><title>${safeTitle}</title><style>body{font:16px system-ui;max-width:760px;margin:2rem auto;background:#111;color:#eee}article{padding:1rem;margin:1rem 0;background:#222;border-radius:12px;white-space:pre-wrap}</style><h1>${safeTitle}</h1>${rows.map((m) => `<article><b>${m.role === "USER" ? a.activePersona?.name || "User" : character.name}</b><p>${(m.swipes[m.activeSwipeIndex] || m.swipes[0] || "").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\\\"": "&quot;" }[c] || c))}</p></article>`).join("")}`;
    const file = new File(Paths.cache, `${safeTitle}.${format}`);
    await file.write(format === "html" ? html : `${chat.title}\n\n${lines}`);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: `Export ${chat.title}`, mimeType: format === "html" ? "text/html" : "text/plain" });
    else Alert.alert("Export ready", file.uri);
  }
  if (!chat || !character) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12, backgroundColor: colors.black }}><Text style={{ color: colors.alabaster200 }}>This chat is unavailable.</Text><Button title="Back to chats" onPress={() => router.back()} /></View>;
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.black }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
    <View style={{ flex: 1, paddingTop: 8 }}>
      <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 12, borderBottomColor: colors.hairline, borderBottomWidth: .5 }}><Ionicons name="chevron-back" size={25} color={colors.accent} onPress={() => router.back()} /><Avatar character={character} size="sm" /><View style={{ flex: 1 }}><Text style={{ color: colors.white, fontFamily: typography.sansSemiBold }}>{chat.title}</Text><Text style={{ color: colors.alabaster400, fontSize: 11 }}>{character.name}</Text></View><Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11 }}>{a.tierSnapshot.remaining === null ? "∞" : a.tierSnapshot.remaining}</Text><Ionicons name="share-outline" size={21} color={colors.accent} onPress={() => Alert.alert("Export chat", undefined, [{ text: "TXT", onPress: () => void exportChat("txt") }, { text: "HTML", onPress: () => void exportChat("html") }, { text: "Cancel", style: "cancel" }])} /><Ionicons name="options-outline" size={22} color={colors.accent} onPress={() => setInspector(true)} /></View>
      {error && <ErrorNotice message={error} />}
      <FlatList data={rows} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16, gap: 12 }} renderItem={({ item }) => <View onTouchEndCapture={() => undefined} style={{ alignSelf: item.role === "USER" ? "flex-end" : "flex-start", maxWidth: "88%", backgroundColor: item.role === "USER" ? colors.userBubble : colors.assistantBubble, borderRadius: 18, padding: 13 }}><Text onLongPress={() => { const text = item.swipes[item.activeSwipeIndex] || item.swipes[0] || ""; const pinned = memories.find((m) => m.text === text); Alert.alert("Pinned memory", undefined, pinned ? [{ text: "Unpin", onPress: () => a.user && void deleteChatMemory(a.user.uid, chat.id, pinned.id) }, { text: "Cancel", style: "cancel" }] : [{ text: "Pin this message", onPress: () => a.user && void addChatMemory(a.user.uid, chat.id, text, "USER") }, { text: "Cancel", style: "cancel" }]); }}><AppText variant={item.role === "ASSISTANT" ? "prose" : "body"}>{normalizeRoleplayAsterisks(item.swipes[item.activeSwipeIndex] || item.swipes[0] || "")}</AppText></Text></View>} />
      {!!stream && <View style={{ marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", maxWidth: "88%", backgroundColor: colors.assistantBubble, borderRadius: 18, padding: 13 }}><AppText variant="prose">{stream}</AppText><ActivityIndicator size="small" color={colors.accent} /></View>}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopColor: colors.hairline, borderTopWidth: .5 }}><Input value={draft} onChangeText={setDraft} placeholder="Write a message…" multiline style={{ flex: 1, maxHeight: 130 }} onSubmitEditing={() => void send()} /><Button title={busy ? "…" : "Send"} disabled={!draft.trim() || busy} onPress={() => void send()} /></View>
    </View>
    <InspectorSheet visible={inspector} onClose={() => setInspector(false)} chat={chat} character={character} messages={userMessages} onSync={syncMemory} />
  </KeyboardAvoidingView>;
}
