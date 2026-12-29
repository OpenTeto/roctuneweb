import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, Text, View, FlatList, StyleSheet, Pressable, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useLocalSearchParams, router, useFocusEffect } from "expo-router";
import { useApp } from "../../state/AppContext";
import { Button, AppText, ErrorNotice, SkeletonRows } from "../../ui";
import { colors, radii, typography } from "../../theme/tokens";
import { fetchMessagePage, fetchMessagesUpToOrder, subscribeMessages, appendMessage, applyMemorySyncBatch, subscribeChatMemories, addChatMemory, deleteChatMemory, updateChatMemory, updateMessageActiveSwipe, updateMessageSwipes, forkChatFromMessage, deleteSingleMessage } from "../../lib/schema";
import type { ChatMessage, ChatMemory } from "../../lib/schema";
import { buildPromptMessages, DEFAULT_SAMPLERS, normalizeRoleplayAsterisks, type ContextBreakdown } from "../../lib/llm/config";
import { fetchWithAppwriteAuth, fetchWithAppwriteAuthStream } from "../../lib/appwrite/client";
import { consumeChatSSE } from "../../lib/llm/sse";
import { InspectorSheet } from "../../components/InspectorSheet";
import { buildChatExport, type ChatExportFormat } from "../../lib/export/chatExport";
import { ChatHeader } from "../../components/ChatHeader";
import { TextPromptModal } from "../../components/TextPromptModal";
import { confirmDeleteChat } from "../../components/chat/chatActions";
import { CharacterDetailSheet } from "../../components/CharacterDetailSheet";
import { CharacterEditorSheet } from "../../components/CharacterEditorSheet";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageRow } from "../../components/chat/MessageRow";
import { ChatComposer } from "../../components/chat/ChatComposer";

type OutgoingQueueItem = { chatId: string; text: string; clientMessageId: string };
const KEEP_RECENT = 6;

const styles = StyleSheet.create({
  emptyChat: { alignItems: "center", paddingVertical: 48, gap: 6, paddingHorizontal: 24 },
  emptyChatTitle: { color: colors.white, fontFamily: typography.sansMedium, fontSize: 14, textAlign: "center" },
  emptyChatDetail: { color: colors.alabaster400, fontFamily: typography.sans, fontSize: 12, lineHeight: 18, textAlign: "center" },
  streamBubble: { marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", maxWidth: "88%", backgroundColor: colors.assistantBubble, borderRadius: 18, padding: 13 },
  pendingBubble: { marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: colors.assistantBubble },
  failedBubble: { marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", backgroundColor: colors.assistantBubble, borderRadius: 18, paddingHorizontal: 13 },
  failedPress: { minHeight: 44, justifyContent: "center" },
  failedText: { color: colors.accentTint, fontSize: 13 },
  listWrap: { flex: 1 },
  listContent: { padding: 16 },
  // Sits inside listWrap, i.e. above the composer row (which carries insets.bottom),
  // so the pill is never under the home indicator.
  jumpLatest: { position: "absolute", right: 18, bottom: 12, zIndex: 2, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.obsidian700, borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: colors.hairlineStrong },
  jumpLatestPending: { borderColor: colors.accent, backgroundColor: colors.accentDeep },
  jumpLatestDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accentTint },
  jumpLatestText: { color: colors.alabaster200, fontSize: 12 },
});

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const a = useApp();
  const chat = a.chats.find((c) => c.id === id);
  const character = a.characters.find((c) => c.id === chat?.characterId);
  const [rows, setRows] = useState<ChatMessage[]>([]);
  const [messagesReady, setMessagesReady] = useState(false);
  const [memories, setMemories] = useState<ChatMemory[]>([]);
  const [draft, setDraft] = useState("");
  const [stream, setStream] = useState("");
  const [streamTarget, setStreamTarget] = useState<{ id: string; mode: "regenerate" | "continue" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [inspector, setInspector] = useState(false);
  const [characterDetail, setCharacterDetail] = useState(false);
  const [characterEdit, setCharacterEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedTarget, setFailedTarget] = useState<ChatMessage | null>(null);
  const [failedSend, setFailedSend] = useState<{ history: Array<{ role: "USER" | "ASSISTANT"; content: string }>; nextOrderIndex: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [editText, setEditText] = useState("");
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [nearLatest, setNearLatest] = useState(true);
  const nearLatestRef = useRef(true);
  const pendingStream = busy || !!stream;
  const userUid = a.user?.uid;
  const chatId = chat?.id;
  const mountedRef = useRef(true);
  const streamAbortRef = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; streamAbortRef.current?.abort(); streamAbortRef.current = null; };
  }, []));
  useEffect(() => {
    if (!id || !userUid) return;
    let live = true;
    void fetchMessagePage(userUid, id, { limit: 100 }).then((p) => live && (setRows(p.messages), setMessagesReady(true))).catch((e) => { setError(String(e)); setMessagesReady(true); });
    const unsub = subscribeMessages(userUid, id, setRows, (e) => setError(e.message));
    const unsubMem = subscribeChatMemories(userUid, id, setMemories, (e) => setError(e.message));
    return () => { live = false; unsub(); unsubMem(); };
  }, [id, userUid]);
  const userMessages = useMemo(() => rows.map((m) => ({ role: m.role, content: m.swipes[m.activeSwipeIndex] || m.swipes[0] || "", orderIndex: m.orderIndex })), [rows]);
  const [autoMemory, setAutoMemory] = useState(true);
  const [autoSummary, setAutoSummary] = useState(true);
  const [autoSummarizing, setAutoSummarizing] = useState(false);
  const turnsSinceExtractRef = useRef(0);
  const lastAutoSummaryCountRef = useRef(0);
  const contextBreakdown = useMemo<ContextBreakdown | null>(() => {
    if (!chat || !character) return null;
    const limits = a.tierSnapshot.limits;
    const base = a.activePreset || DEFAULT_SAMPLERS;
    const samplers = chat.useSamplerOverride
      ? { ...base, temperature: chat.temperatureOverride, topP: chat.topPOverride, minP: chat.minPOverride, repetitionPenalty: chat.repetitionPenaltyOverride, maxTokens: chat.maxTokensOverride }
      : base;
    const effectiveSamplers = { ...samplers, contextLimit: Math.min(samplers.contextLimit, limits.contextLimit) };
    return buildPromptMessages({
      writingStyle: a.settings?.writingStyle || "GROUNDED_MODERN",
      styleOverride: chat.styleOverride,
      customSystemPrompt: a.settings?.customSystemPrompt || "",
      character,
      persona: a.activePersona ? { name: a.activePersona.name, description: a.activePersona.description } : null,
      memorySummary: chat.memorySummary,
      pinnedMemories: memories.map((m) => m.text),
      liveState: chat.liveState,
      authorsNote: chat.authorsNote,
      messages: userMessages,
      samplers: effectiveSamplers,
    }).breakdown;
  }, [chat, character, a.tierSnapshot.limits, a.activePreset, a.settings?.writingStyle, a.settings?.customSystemPrompt, a.activePersona, memories, userMessages]);
  const messageKeyExtractor = useCallback((m: ChatMessage) => m.id, []);
  useEffect(() => {
    if (!autoSummary || autoSummarizing || !chat || !character || !a.user || !contextBreakdown) return;
    const allowMemory = (a.tierSnapshot.limits as { allowMemory?: boolean }).allowMemory !== false;
    if (!allowMemory) return;
    const ratio = contextBreakdown.totalTokens / Math.max(1, contextBreakdown.contextLimit);
    if (ratio < 0.9) return;
    const uid = a.user.uid;
    const chatIdNow = chat.id;
    const existingSummary = chat.memorySummary;
    const liveState = chat.liveState;
    const characterName = character.name;
    const userName = a.activePersona?.name || "User";
    const pinned = memories.map((m) => m.text);
    const cutoff = chat.summaryUpToOrder ?? -1;
    const active = userMessages
      .map((m, i) => ({ ...m, orderIndex: m.orderIndex ?? i }))
      .filter((m) => m.orderIndex > cutoff && m.content.trim().length > 0);
    if (active.length <= KEEP_RECENT) return;
    if (lastAutoSummaryCountRef.current === active.length) return;
    const older = active.slice(0, -KEEP_RECENT);
    const lastOrder = older[older.length - 1].orderIndex;
    if (lastOrder === undefined) return;
    lastAutoSummaryCountRef.current = active.length;
    setAutoSummarizing(true);
    void (async () => {
      try {
        const res = await fetchWithAppwriteAuth("/api/llm/summarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ existingSummary, characterName, userName, pinnedMemories: pinned, liveState, messages: older.map(({ role, content }) => ({ role, content })) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        if (typeof data?.summary === "string" && data.summary.trim()) {
          await updateChatMemory(uid, chatIdNow, { memorySummary: data.summary.trim(), summaryUpToOrder: lastOrder });
        }
      } catch {
        lastAutoSummaryCountRef.current = 0;
      } finally {
        if (mountedRef.current) setAutoSummarizing(false);
      }
    })();
  }, [autoSummary, autoSummarizing, chat, character, a.user, a.tierSnapshot.limits, a.activePersona, contextBreakdown, userMessages, memories]);
  const handleDraft = useCallback((value: string) => setDraft(value), []);
  // Same 140px pin threshold as web ChatView (`isNearBottomRef`): streaming
  // only auto-follows while the reader is pinned to the bottom.
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const pinned = contentSize.height - layoutMeasurement.height - contentOffset.y < 140;
    nearLatestRef.current = pinned;
    setNearLatest(pinned);
  }, []);
  const pinToLatest = useCallback(() => { nearLatestRef.current = true; setNearLatest(true); }, []);
  const jumpToLatest = useCallback(() => { listRef.current?.scrollToEnd({ animated: true }); pinToLatest(); }, [pinToLatest]);
  useEffect(() => {
    // Composer focus shrinks the list through KeyboardAvoidingView; keep the
    // last messages visible when the reader was pinned before the keyboard rose.
    const sub = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => {
      if (!nearLatestRef.current) return;
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    return () => sub.remove();
  }, []);

  async function syncMemory(history?: Array<{ role: "USER" | "ASSISTANT"; content: string }>) {
    if (!a.user || !chat || !character) throw new Error("Chat is unavailable.");
    const persona = a.activePersona;
    const response = await fetchWithAppwriteAuth("/api/llm/sync-memory", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: (history ?? userMessages).slice(-12), characterName: character.name, userName: persona?.name || "User", knownProfile: [character.personality, character.backstory, persona?.description].filter(Boolean).join("\n"), memorySummary: chat.memorySummary, existingMemories: memories, currentLiveState: chat.liveState, allowPinnedMutations: true }),
    });
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body?.error || `Memory sync failed (${response.status})`); }
    const data = await response.json();
    await applyMemorySyncBatch(a.user.uid, chat.id, { liveState: data.liveState ? (typeof data.liveState === "string" ? data.liveState : JSON.stringify(data.liveState)) : undefined, pinnedAdd: Array.isArray(data.pinnedAdd) ? data.pinnedAdd : [], pinnedReplace: Array.isArray(data.pinnedReplace) ? data.pinnedReplace : [], existingMemories: memories });
  }

  async function completeLast(mode: "regenerate" | "continue" | "new", target: ChatMessage | null, opts?: { history?: Array<{ role: "USER" | "ASSISTANT"; content: string }>; nextOrderIndex?: number }) {
    if (busy || !a.user || !chat || !character || !a.online) return;
    if (mode === "regenerate") void Haptics.selectionAsync();
    setError(null); setFailedTarget(null); setFailedSend(null); setBusy(true); setStream("");
    setStreamTarget(target && (mode === "regenerate" || mode === "continue") ? { id: target.id, mode } : null);
    const controller = new AbortController();
    streamAbortRef.current = controller;
    try {
      const history = opts?.history ?? rows.filter((m) => m.orderIndex <= (target?.orderIndex ?? -1)).map((m) => ({ role: m.role, content: m.swipes[m.activeSwipeIndex] || m.swipes[0] || "" }));
      const promptHistory = mode === "continue" || mode === "new" ? history : history.slice(0, -1);
      const samplers = chat.useSamplerOverride ? { ...(a.activePreset || DEFAULT_SAMPLERS), temperature: chat.temperatureOverride, topP: chat.topPOverride, minP: chat.minPOverride, repetitionPenalty: chat.repetitionPenaltyOverride, maxTokens: chat.maxTokensOverride } : a.activePreset || DEFAULT_SAMPLERS;
      const prompt = buildPromptMessages({ writingStyle: a.settings?.writingStyle || "GROUNDED_MODERN", styleOverride: chat.styleOverride, customSystemPrompt: a.settings?.customSystemPrompt || "", character, persona: a.activePersona ? { name: a.activePersona.name, description: a.activePersona.description } : null, memorySummary: chat.memorySummary, pinnedMemories: memories.map((m) => m.text), liveState: chat.liveState, authorsNote: chat.authorsNote, messages: promptHistory, samplers, continueMode: mode === "continue" });
      const res = await fetchWithAppwriteAuthStream("/api/llm/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: prompt.messages, samplers }), signal: controller.signal });
      if (!res.ok) { const data = await res.json().catch(() => ({})); if (data?.tierSnapshot && typeof data.tierSnapshot === "object") a.setTierSnapshot(data.tierSnapshot); throw new Error(data?.error || `Server returned ${res.status}`); }
      a.applyQuotaHeaders(res.headers);
      let firstToken = true;
      const result = await consumeChatSSE(res, (acc) => {
        if (mountedRef.current && !controller.signal.aborted) {
          if (firstToken && acc.trim().length > 0) { firstToken = false; void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }
          setStream(normalizeRoleplayAsterisks(acc, { isStreaming: true }));
        }
      });
      if (!mountedRef.current || controller.signal.aborted) return;
      const generated = normalizeRoleplayAsterisks(result.content).trim();
      if (!generated) throw new Error("The model returned an empty reply.");
      const now = Date.now();
      if (mode === "new" || !target) {
        await appendMessage(a.user.uid, chat.id, { role: "ASSISTANT", content: generated, orderIndex: opts?.nextOrderIndex ?? (rows.at(-1)?.orderIndex ?? -1) + 1 });
      } else {
        const swipes = [...target.swipes];
        let active = target.activeSwipeIndex;
        if (mode === "regenerate") { swipes.push(generated); if (swipes.length > 30) swipes.shift(); active = swipes.length - 1; }
        else { const existing = swipes[active] || ""; swipes[active] = `${existing}${existing.endsWith(" ") || existing.endsWith("\n") ? "" : " "}${generated}`; }
        setRows((prev) => prev.map((m) => m.id === target.id ? { ...m, swipes, activeSwipeIndex: active, updatedAt: now } : m));
        await updateMessageSwipes(a.user.uid, chat.id, target.id, swipes, active, rows.at(-1)?.id === target.id ? swipes[active] : undefined, now);
      }
      turnsSinceExtractRef.current += 1;
      const allowMemory = (a.tierSnapshot.limits as { allowMemory?: boolean }).allowMemory !== false;
      if (autoMemory && allowMemory && turnsSinceExtractRef.current >= 4) {
        turnsSinceExtractRef.current = 0;
        const fullHistory = mode === "new" ? [...history, { role: "ASSISTANT" as const, content: generated }] : [...history.slice(0, -1), { role: "ASSISTANT" as const, content: generated }];
        void syncMemory(fullHistory).catch(() => {});
      }
    } catch (e) { if (mountedRef.current && !controller.signal.aborted) { if (target) setFailedTarget(target); else if (opts?.history) setFailedSend({ history: opts.history, nextOrderIndex: opts.nextOrderIndex ?? (rows.at(-1)?.orderIndex ?? -1) + 1 }); setError(e instanceof Error && e.message ? e.message : "Yanıt alınamadı. Yeniden deneyebilirsin."); } }
    finally { if (streamAbortRef.current === controller) streamAbortRef.current = null; if (mountedRef.current) { setStream(""); setStreamTarget(null); setBusy(false); } }
  }
  async function forkFrom(target: ChatMessage) {
    if (busy || !a.user || !chat) return;
    setBusy(true);
    try {
      const newId = await forkChatFromMessage(a.user.uid, chat, rows.filter((m) => m.orderIndex <= target.orderIndex), memories, target.orderIndex);
      router.replace(`/chat/${newId}`);
    } catch (e) { if (mountedRef.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (mountedRef.current) setBusy(false); }
  }
  function startEdit(item: ChatMessage) { setEditingId(item.id); setEditText(item.swipes[item.activeSwipeIndex] || item.swipes[0] || ""); }
  const cancelEdit = useCallback(() => { setEditingId(null); setEditText(""); }, []);
  async function saveEdit(msg: ChatMessage, regenerateAfter: boolean) {
    const clean = editText.trim();
    if (!clean || !a.user || !chat || busy) return;
    const index = rows.findIndex((m) => m.id === msg.id);
    if (index < 0) return;
    void Haptics.selectionAsync();
    const prevSwipes = msg.swipes; const prevUpdatedAt = msg.updatedAt;
    const nextSwipes = [...msg.swipes]; nextSwipes[msg.activeSwipeIndex] = clean;
    const now = Date.now();
    const isLast = rows.at(-1)?.id === msg.id;
    setRows((prev) => prev.map((m) => m.id === msg.id ? { ...m, swipes: nextSwipes, updatedAt: now } : m));
    setEditingId(null); setEditText("");
    try { await updateMessageSwipes(a.user.uid, chat.id, msg.id, nextSwipes, msg.activeSwipeIndex, isLast ? clean : undefined, now); }
    catch (e) { if (mountedRef.current) { setRows((prev) => prev.map((m) => m.id === msg.id ? { ...m, swipes: prevSwipes, updatedAt: prevUpdatedAt } : m)); setError(String(e)); } return; }
    if (regenerateAfter && msg.role === "USER" && !busy) {
      const cutoff = chat.summaryUpToOrder ?? -1;
      const historyUpToEdited: Array<{ role: "USER" | "ASSISTANT"; content: string }> = [
        ...rows.slice(0, index).filter((m) => m.orderIndex > cutoff).map((m) => ({ role: m.role, content: m.swipes[m.activeSwipeIndex] || m.swipes[0] || "" })),
        { role: "USER" as const, content: clean },
      ];
      const nextMsg = rows[index + 1];
      if (nextMsg && nextMsg.role === "ASSISTANT") await completeLast("regenerate", nextMsg, { history: historyUpToEdited });
      else await completeLast("new", null, { history: historyUpToEdited, nextOrderIndex: msg.orderIndex + 1 });
    }
  }
  const saveEditRef = useRef(saveEdit); saveEditRef.current = saveEdit;
  const handleSaveEdit = useCallback((item: ChatMessage, regenerateAfter: boolean) => { void saveEditRef.current(item, regenerateAfter); }, []);
  function messageActions(item: ChatMessage) {
    if (item.role === "USER") {
      const editAction = { text: "Edit", onPress: () => startEdit(item) };
      const text0 = item.swipes[item.activeSwipeIndex] || item.swipes[0] || "";
      const pinned0 = memories.find((m) => m.text === text0);
      const rest: Array<{ text: string; onPress: () => void; style?: "destructive" }> = [
        { text: "Copy", onPress: () => { void Clipboard.setStringAsync(text0); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } },
        editAction,
        { text: "Fork", onPress: () => void forkFrom(item) },
        pinned0 ? { text: "Unpin memory", onPress: () => a.user && void deleteChatMemory(a.user.uid, chat!.id, pinned0.id) } : { text: "Pin this message", onPress: () => a.user && void addChatMemory(a.user.uid, chat!.id, text0, "USER") },
        { text: "Delete", style: "destructive", onPress: () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); if (a.user && chat) void deleteSingleMessage(a.user.uid, chat.id, rows, item.id).then(() => setRows((prev) => prev.filter((m) => m.id !== item.id))).catch((e) => setError(String(e))); } },
      ];
      Alert.alert("Message actions", undefined, [...rest, { text: "Cancel", style: "cancel" }]);
      return;
    }
    messageActionsAI(item);
  }
  function messageActionsAI(item: ChatMessage) {
    const text = item.swipes[item.activeSwipeIndex] || item.swipes[0] || "";
    const pinned = memories.find((m) => m.text === text);
    const actions: Array<{ text: string; onPress: () => void; style?: "destructive" }> = [{ text: "Copy", onPress: () => { void Clipboard.setStringAsync(text); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } }];
    if (item.role === "ASSISTANT" && rows.at(-1)?.id === item.id) actions.push({ text: "Regenerate", onPress: () => void completeLast("regenerate", item) }, { text: "Continue", onPress: () => void completeLast("continue", item) });
    actions.push({ text: "Fork", onPress: () => void forkFrom(item) });
    actions.push(pinned ? { text: "Unpin memory", onPress: () => a.user && void deleteChatMemory(a.user.uid, chat!.id, pinned.id) } : { text: "Pin this message", onPress: () => a.user && void addChatMemory(a.user.uid, chat!.id, text, item.role === "USER" ? "USER" : "AI") });
    actions.push({ text: "Delete", style: "destructive", onPress: () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); if (a.user && chat) void deleteSingleMessage(a.user.uid, chat.id, rows, item.id).then(() => setRows((prev) => prev.filter((m) => m.id !== item.id))).catch((e) => setError(String(e))); } });
    Alert.alert("Message actions", undefined, [...actions, { text: "Cancel", style: "cancel" }]);
  }
  const messageActionsRef = useRef(messageActions);
  messageActionsRef.current = messageActions;
  const stableMessageActions = useCallback((item: ChatMessage) => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); messageActionsRef.current(item); }, []);

  const onSwipeMessage = useCallback((message: ChatMessage, dx: number) => {
    if (Math.abs(dx) < 36 || busy || !a.user || !chat) return;
    const index = (message.activeSwipeIndex + (dx < 0 ? 1 : -1) + message.swipes.length) % message.swipes.length;
    void Haptics.selectionAsync();
    const now = Date.now();
    setRows((prev) => prev.map((m) => m.id === message.id ? { ...m, activeSwipeIndex: index, updatedAt: now } : m));
    void updateMessageActiveSwipe(a.user.uid, chat.id, message.id, index, message.swipes.length, rows.at(-1)?.id === message.id ? message.swipes[index] : undefined, now).catch((e) => { if (mountedRef.current) setError(String(e)); });
  }, [busy, a.user, chat, rows]);
  const renderMessageItem = useCallback(({ item, index }: { item: ChatMessage; index: number }) => <MessageRow item={item} text={normalizeRoleplayAsterisks(item.swipes[item.activeSwipeIndex] || item.swipes[0] || "")} mainName={character?.name || "Assistant"} sideAvatars={{ ...(character?.sideCharacterAvatars ?? {}), ...(chat?.sideCharacterAvatars ?? {}) }} editing={editingId === item.id} editText={editingId === item.id ? editText : ""} busyEdit={busy} streamState={streamTarget?.id === item.id ? streamTarget.mode : undefined} streamText={streamTarget?.id === item.id ? stream : ""} isGrouped={index > 0 && rows[index - 1]?.role === item.role} onEditText={setEditText} onSaveEdit={handleSaveEdit} onCancelEdit={cancelEdit} onLongPress={stableMessageActions} onSwipe={onSwipeMessage} />, [stableMessageActions, onSwipeMessage, character, editingId, editText, busy, streamTarget, stream, rows, handleSaveEdit, cancelEdit, chat?.sideCharacterAvatars]);

  async function sendMessage(text: string, queueOnFailure = true, clientMessageId?: string): Promise<boolean> {
    if (!text || busy || !a.user || !chat || !character) return false;
    const stableMessageId = clientMessageId || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (!a.online) {
      if (queueOnFailure) {
        const key = `norys.outgoing.${a.user.uid}`;
        const queued = JSON.parse(await AsyncStorage.getItem(key) || "[]") as OutgoingQueueItem[];
        queued.push({ chatId: chat.id, text, clientMessageId: stableMessageId });
        await AsyncStorage.setItem(key, JSON.stringify(queued));
        setError("You're offline. Message queued and will retry when connection returns.");
      }
      return false;
    }
    setError(null); setFailedTarget(null); setFailedSend(null); setDraft(""); setBusy(true);
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let serverAccepted = false;
    let retryHistory: Array<{ role: "USER" | "ASSISTANT"; content: string }> | null = null;
    let retryNextOrderIndex = 0;
    try {
      const next = [...userMessages, { role: "USER" as const, content: text }];
      const userOrderIndex = (rows.at(-1)?.orderIndex ?? -1) + 1;
      retryHistory = next;
      retryNextOrderIndex = userOrderIndex + 1;
      await appendMessage(a.user.uid, chat.id, { role: "USER", content: text, orderIndex: userOrderIndex });
      const samplers = chat.useSamplerOverride ? { ...(a.activePreset || DEFAULT_SAMPLERS), temperature: chat.temperatureOverride, topP: chat.topPOverride, minP: chat.minPOverride, repetitionPenalty: chat.repetitionPenaltyOverride, maxTokens: chat.maxTokensOverride } : a.activePreset || DEFAULT_SAMPLERS;
      const prompt = buildPromptMessages({ writingStyle: a.settings?.writingStyle || "GROUNDED_MODERN", styleOverride: chat.styleOverride, customSystemPrompt: a.settings?.customSystemPrompt || "", character, persona: a.activePersona ? { name: a.activePersona.name, description: a.activePersona.description } : null, memorySummary: chat.memorySummary, pinnedMemories: memories.map((m) => m.text), liveState: chat.liveState, authorsNote: chat.authorsNote, messages: next, samplers });
      const res = await fetchWithAppwriteAuthStream("/api/llm/chat", { method: "POST", headers: { "Content-Type": "application/json", "X-Norys-Client-Message-ID": stableMessageId, "X-Norys-Chat-ID": chat.id }, body: JSON.stringify({ messages: prompt.messages, samplers }), signal: controller.signal });
      if (!res.ok) { const data = await res.json().catch(() => ({})); if (data?.tierSnapshot && typeof data.tierSnapshot === "object") a.setTierSnapshot(data.tierSnapshot); throw new Error(data?.error || `Server returned ${res.status}`); }
      serverAccepted = true;
      a.applyQuotaHeaders(res.headers);
      let firstToken = true;
      const result = await consumeChatSSE(res, (acc) => {
        if (mountedRef.current && !controller.signal.aborted) {
          if (firstToken && acc.trim().length > 0) { firstToken = false; void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }
          setStream(normalizeRoleplayAsterisks(acc, { isStreaming: true }));
        }
      });
      if (!mountedRef.current || controller.signal.aborted) return serverAccepted;
      const answer = normalizeRoleplayAsterisks(result.content);
      await appendMessage(a.user.uid, chat.id, { role: "ASSISTANT", content: answer, orderIndex: (rows.at(-1)?.orderIndex ?? -1) + 2 });
      if (mountedRef.current) setStream("");
      return true;
    } catch (e) {
      if (serverAccepted || !mountedRef.current || controller.signal.aborted) return serverAccepted;
      if (queueOnFailure && !a.online && a.user) {
        const key = `norys.outgoing.${a.user.uid}`;
        const queued = JSON.parse(await AsyncStorage.getItem(key) || "[]") as OutgoingQueueItem[];
        queued.push({ chatId: chat.id, text, clientMessageId: stableMessageId });
        await AsyncStorage.setItem(key, JSON.stringify(queued));
        setError("Connection dropped. Message queued for retry.");
      } else { if (retryHistory) setFailedSend({ history: retryHistory, nextOrderIndex: retryNextOrderIndex }); setError(e instanceof Error ? e.message : String(e)); }
      return false;
    }
    finally { if (streamAbortRef.current === controller) streamAbortRef.current = null; if (mountedRef.current) setBusy(false); }
  }
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  const handleSend = useCallback(() => { const text = draft.trim(); if (!text || busy) return; void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); pinToLatest(); setDraft(""); void sendMessageRef.current(text); setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50); }, [draft, busy, pinToLatest]);
  const handleStop = useCallback(() => streamAbortRef.current?.abort(), []);
  const choosePersona = useCallback(() => Alert.alert("Persona", undefined, [...a.personas.map((p) => ({ text: p.name, onPress: () => void a.updateSettings({ activePersonaId: p.id }) })), { text: "User", onPress: () => void a.updateSettings({ activePersonaId: "" }) }, { text: "Cancel", style: "cancel" }]), [a]);
  const choosePreset = useCallback(() => Alert.alert("Preset", undefined, [...a.presets.map((p) => ({ text: p.name, onPress: () => void a.updateSettings({ activePresetId: p.id }) })), { text: "Cancel", style: "cancel" }]), [a]);
  useEffect(() => {
    if (!a.online || !userUid || !chatId || busy) return;
    let cancelled = false;
    const key = `norys.outgoing.${userUid}`;
    void (async () => {
      const queued = JSON.parse(await AsyncStorage.getItem(key) || "[]") as OutgoingQueueItem[];
      const index = queued.findIndex((item) => item.chatId === chatId);
      if (cancelled || index < 0) return;
      const [storedItem] = queued.splice(index, 1);
      const item: OutgoingQueueItem = { ...storedItem, clientMessageId: storedItem.clientMessageId || `${Date.now()}-${Math.random().toString(36).slice(2)}` };
      await AsyncStorage.setItem(key, JSON.stringify(queued));
      const accepted = await sendMessageRef.current(item.text, false, item.clientMessageId);
      if (!accepted) {
        const latest = JSON.parse(await AsyncStorage.getItem(key) || "[]") as OutgoingQueueItem[];
        if (!latest.some((queuedItem) => queuedItem.clientMessageId === item.clientMessageId)) latest.push(item);
        await AsyncStorage.setItem(key, JSON.stringify(latest));
      }
    })().catch((e) => { if (mountedRef.current) setError(`Queued retry failed: ${String(e)}`); });
    return () => { cancelled = true; };
  }, [a.online, userUid, chatId, busy]);
  async function exportChat(format: ChatExportFormat) {
    if (!chat || !character || !a.user) return;
    // Web resolves the whole history before export; mirror that instead of
    // exporting only the loaded window.
    const lastOrder = rows.length > 0 ? Math.max(...rows.map((m) => m.orderIndex)) : 0;
    const allRows = rows.length > 0
      ? await fetchMessagesUpToOrder(a.user.uid, chat.id, lastOrder).catch(() => rows)
      : rows;
    const result = buildChatExport(format, {
      chatTitle: chat.title,
      characterName: character.name,
      userName: a.activePersona?.name || "User",
      messages: allRows,
    });
    if (result.messageCount === 0) { Alert.alert("Export chat", "No messages to export."); return; }
    try {
      const file = new File(Paths.cache, result.filename);
      await file.write(result.content);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: `Export ${chat.title}`, mimeType: result.mimeType });
      else Alert.alert("Export ready", file.uri);
    } catch (e) {
      Alert.alert("Export failed", String(e));
    }
  }
  function confirmDeleteCurrentChat() {
    if (!chat || !a.user || busy) return;
    const chatId = chat.id;
    confirmDeleteChat({
      title: chat.title,
      onDelete: () => {
        void a.deleteChats([chatId]).then(() => { if (mountedRef.current) router.back(); }).catch((e) => { if (mountedRef.current) setError(String(e)); });
      },
    });
  }
  const handleBack = useCallback(() => router.back(), []);
  const handleShowCharacter = useCallback(() => setCharacterDetail(true), []);
  const handleRenamePress = useCallback(() => setRenaming(true), []);
  const handleInspectorPress = useCallback(() => setInspector(true), []);
  const headerDeleteRef = useRef(confirmDeleteCurrentChat);
  headerDeleteRef.current = confirmDeleteCurrentChat;
  const handleDeletePress = useCallback(() => headerDeleteRef.current(), []);
  const openExportMenu = () => Alert.alert("Export chat", `${rows.length}${rows.length >= 100 ? "+" : ""} ${rows.length === 1 ? "message" : "messages"}`, [{ text: "Web Transcript (.html)", onPress: () => void exportChat("html") }, { text: "Markdown (.md)", onPress: () => void exportChat("md") }, { text: "Plain Text (.txt)", onPress: () => void exportChat("txt") }, { text: "Cancel", style: "cancel" }]);
  const headerExportRef = useRef(openExportMenu);
  headerExportRef.current = openExportMenu;
  const handleExportPress = useCallback(() => headerExportRef.current(), []);
  const handleListContentSizeChange = useCallback(() => { if (nearLatestRef.current) listRef.current?.scrollToEnd({ animated: true }); }, []);
  if (!chat || !character) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12, backgroundColor: colors.black }}><Text style={{ color: colors.alabaster200 }}>This chat is unavailable.</Text><Button title="Back to chats" onPress={() => router.back()} /></View>;
  // iOS shrinks via KeyboardAvoidingView padding; Android resizes the window itself
  // (app.json android.softwareKeyboardLayoutMode = "resize"), so behavior stays
  // undefined there to avoid double padding.
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.black }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
    <View style={{ flex: 1, paddingTop: insets.top + 4 }}>
      <ChatHeader character={character} title={chat.title} tier={a.tierSnapshot} breakdown={contextBreakdown} onBack={handleBack} onShowCharacter={handleShowCharacter} onRename={handleRenamePress} onDelete={handleDeletePress} onExport={handleExportPress} onInspector={handleInspectorPress} />
      {error && <ErrorNotice message={error} onRetry={failedTarget ? () => { const target = failedTarget; setFailedTarget(null); void completeLast("regenerate", target); } : failedSend ? () => { const info = failedSend; setFailedSend(null); void completeLast("new", null, info); } : undefined} retryLabel="Tekrar dene" testID="chat-error" />}
      <View style={styles.listWrap}>
        {messagesReady ? <FlatList ref={listRef} data={rows} keyExtractor={messageKeyExtractor} contentContainerStyle={styles.listContent} renderItem={renderMessageItem} initialNumToRender={20} maxToRenderPerBatch={12} windowSize={9} ListEmptyComponent={!busy && !stream ? <View style={styles.emptyChat}><Text style={styles.emptyChatTitle}>Begin your scene with {character.name}</Text><Text style={styles.emptyChatDetail}>Send an opening message below, or send a single space (&quot; &quot;) to let {character.name} continue.</Text></View> : undefined} onScroll={handleScroll} scrollEventThrottle={16} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" onContentSizeChange={handleListContentSizeChange} /> : <SkeletonRows count={5} />}
        {!nearLatest && <Pressable testID="chat-jump-latest" accessibilityRole="button" accessibilityLabel={pendingStream ? "New reply streaming — jump to latest message" : "Jump to latest message"} onPress={jumpToLatest} style={[styles.jumpLatest, pendingStream && styles.jumpLatestPending]}><View style={styles.jumpLatestDot} /><Text style={styles.jumpLatestText}>↓ Latest</Text></Pressable>}
      </View>
      {!!stream && !streamTarget && <View style={styles.streamBubble}><AppText variant="prose">{stream}<Text style={{color:colors.accent}}>▍</Text></AppText></View>}{busy&&!stream&&!streamTarget&&<View style={styles.pendingBubble}><ActivityIndicator size="small" color={colors.accent}/></View>}
      {failedTarget && <View style={styles.failedBubble}><Pressable testID="chat-stream-retry" accessibilityRole="button" accessibilityLabel="Yanıt alınamadı — tekrar dene" onPress={() => { const target = failedTarget; setFailedTarget(null); void completeLast("regenerate", target); }} style={styles.failedPress}><Text style={styles.failedText}>Yanıt alınamadı — tekrar dene</Text></Pressable></View>}
      <View style={{ paddingBottom: insets.bottom }}>
        <ChatComposer draft={draft} busy={busy} onDraft={handleDraft} onSend={handleSend} onStop={handleStop} persona={a.activePersona?.name || "User"} presets={a.presets.map((p) => p.name)} activePresetId={a.activePreset?.name} onPersona={choosePersona} onPreset={choosePreset} />
      </View>
    </View>
    <CharacterDetailSheet visible={characterDetail} character={character ?? null} onClose={() => setCharacterDetail(false)} onEdit={() => { setCharacterDetail(false); setCharacterEdit(true); }} />
    <CharacterEditorSheet visible={characterEdit} initialCard={character ?? null} onClose={() => setCharacterEdit(false)} />
    <InspectorSheet visible={inspector} onClose={() => setInspector(false)} chat={chat} character={character} messages={userMessages} onSync={syncMemory} breakdown={contextBreakdown} autoMemory={autoMemory} autoSummary={autoSummary} onToggleAutoMemory={setAutoMemory} onToggleAutoSummary={setAutoSummary} />
    <TextPromptModal visible={renaming} title="Rename chat" placeholder="Conversation title" initialValue={chat.title} confirmLabel="Rename" onCancel={() => setRenaming(false)} onConfirm={async (next) => { const clean = next.trim(); setRenaming(false); if (!clean || clean === chat.title) return; try { await a.renameChat(chat.id, clean); } catch (e) { if (mountedRef.current) setError(String(e)); } }} />
  </KeyboardAvoidingView>;
}
