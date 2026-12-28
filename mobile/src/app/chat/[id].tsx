import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, PanResponder, Platform, Text, View, FlatList, StyleSheet, Pressable, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useLocalSearchParams, router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../../state/AppContext";
import { Input, Button, AppText, ErrorNotice, SkeletonRows } from "../../ui";
import { colors, typography, layout } from "../../theme/tokens";
import { fetchMessagePage, subscribeMessages, appendMessage, applyMemorySyncBatch, subscribeChatMemories, addChatMemory, deleteChatMemory, updateMessageActiveSwipe, updateMessageSwipes, forkChatFromMessage, deleteSingleMessage } from "../../lib/schema";
import type { ChatMessage, ChatMemory } from "../../lib/schema";
import { buildPromptMessages, DEFAULT_SAMPLERS, normalizeRoleplayAsterisks, splitIntoChatSegments, type ContextBreakdown } from "../../lib/llm/config";
import { fetchWithAppwriteAuth, fetchWithAppwriteAuthStream } from "../../lib/appwrite/client";
import { consumeChatSSE } from "../../lib/llm/sse";
import { InspectorSheet } from "../../components/InspectorSheet";
import { ChatHeader } from "../../components/ChatHeader";
import { TextPromptModal } from "../../components/TextPromptModal";
import { CharacterDetailSheet } from "../../components/CharacterDetailSheet";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { ChatMessageSegments } from "../../components/ChatMessageSegments";
import { radii } from "../../theme/tokens";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MessageRow = memo(function MessageRow({ item, text, mainName, sideAvatars, editing, editText, busyEdit, streamState, streamText, isGrouped, onEditText, onSaveEdit, onCancelEdit, onLongPress, onSwipe }: { item: ChatMessage; text: string; mainName: string; sideAvatars?: Record<string, string>; editing: boolean; editText: string; busyEdit: boolean; streamState?: "regenerate" | "continue"; streamText: string; isGrouped: boolean; onEditText: (value: string) => void; onSaveEdit: (regenerate: boolean) => void; onCancelEdit: () => void; onLongPress: (item: ChatMessage) => void; onSwipe: (item: ChatMessage, dx: number) => void }) {
  const swipePan = PanResponder.create({ onStartShouldSetPanResponder: () => false, onMoveShouldSetPanResponder: (_e, g) => !editing && item.role === "ASSISTANT" && item.swipes.length > 1 && Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2, onPanResponderRelease: (_e, g) => onSwipe(item, g.dx) });
  const isUser = item.role === "USER";
  const segments = splitIntoChatSegments(text, isUser, { mainCharacterName: mainName });
  const editControls = <View style={styles.editActions}>
    <Pressable accessibilityRole="button" accessibilityLabel="Cancel edit" onPress={onCancelEdit} style={styles.editBtn}><Text style={styles.editBtnText}>Cancel</Text></Pressable>
    {isUser ? <>
      <Pressable accessibilityRole="button" accessibilityLabel="Save only" onPress={() => onSaveEdit(false)} style={styles.editBtn}><Text style={styles.editBtnText}>Save only</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Save and regenerate" disabled={busyEdit} onPress={() => onSaveEdit(true)} style={[styles.editBtn, styles.editPrimary, busyEdit && { opacity: .5 }]}><Text style={[styles.editBtnText, { color: colors.white }]}>Save &amp; Regenerate</Text></Pressable>
    </> : <Pressable accessibilityRole="button" accessibilityLabel="Save edit" onPress={() => onSaveEdit(false)} style={[styles.editBtn, styles.editPrimary]}><Text style={[styles.editBtnText, { color: colors.white }]}>Save</Text></Pressable>}
  </View>;
  const liveText = streamState === "regenerate" ? streamText : streamState === "continue" ? `${text}${text && streamText ? (text.endsWith(" ") || text.endsWith("\n") ? "" : " ") : ""}${streamText}` : "";
  return <View style={[styles.messageRow, item.role === "USER" ? styles.userRow : styles.assistantRow, !isGrouped && styles.groupStart]} {...swipePan.panHandlers}>
    {!isUser && !isGrouped && <Text style={styles.speakerLabel}>{mainName}</Text>}
    {streamState ? <View style={styles.messageContent} accessibilityLabel={streamState === "continue" ? "Continuing response" : "Regenerating response"}>
      {liveText ? <ChatMessageSegments segments={splitIntoChatSegments(liveText, false, { mainCharacterName: mainName, isStreaming: true })} isUser={false} mainName={mainName} sideAvatars={sideAvatars} /> : <View style={styles.inlineTyping}><ActivityIndicator size="small" color={colors.accent} /></View>}
      {!!liveText && <Text style={{ color: colors.accent }}>▍</Text>}
    </View> : editing ? <View style={{ flex: 1, gap: 8, minWidth: 260 }}>
      <Input value={editText} onChangeText={onEditText} multiline accessibilityLabel="Edit message content" placeholder="Edit message…" style={{ minHeight: 96, textAlignVertical: "top", paddingTop: 10 }} />
      {editControls}
    </View> : <View style={styles.messageContent}><Pressable onLongPress={() => onLongPress(item)} delayLongPress={360} style={{ flex: 1 }}><ChatMessageSegments segments={segments} isUser={isUser} mainName={mainName} sideAvatars={sideAvatars} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Message actions" hitSlop={8} onPress={() => onLongPress(item)} style={styles.actionButton}><Ionicons name="ellipsis-horizontal" size={17} color={colors.alabaster400} /></Pressable></View>}
    {!editing && !streamState && <Text style={styles.meta}>{new Date(item.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · {text.trim()?Math.ceil(text.trim().split(/\\s+/).length*1.35):0} tok</Text>}
    {!editing && !streamState && item.role === "ASSISTANT" && item.swipes.length > 1 && <View style={styles.swipeControls}><Pressable accessibilityLabel="Previous response" onPress={() => onSwipe(item, 1)} hitSlop={8}><Ionicons name="chevron-back" size={16} color={colors.alabaster200}/></Pressable><Text style={styles.swipeHint}>{item.activeSwipeIndex + 1}/{item.swipes.length}</Text><Pressable accessibilityLabel="Next response" onPress={() => onSwipe(item, -1)} hitSlop={8}><Ionicons name="chevron-forward" size={16} color={colors.alabaster200}/></Pressable></View>}
  </View>;
});
const ChatComposer = memo(function ChatComposer({ draft, busy, onDraft, onSend, onStop, persona, presets, activePresetId, onPersona, onPreset }: { draft: string; busy: boolean; onDraft: (value: string) => void; onSend: () => void; onStop: () => void; persona: string; presets: string[]; activePresetId?: string; onPersona: () => void; onPreset: () => void }) {
  const scale=useSharedValue(1);const pressStyle=useAnimatedStyle(()=>({transform:[{scale:scale.value}]}));const count=draft.length;return <View style={styles.composerWrap}><View style={styles.pickerRow}><Pressable onPress={onPersona} style={styles.pickerChip}><Text numberOfLines={1} style={styles.pickerText}>◉ {persona}</Text></Pressable><Pressable onPress={onPreset} style={styles.pickerChip}><Text numberOfLines={1} style={styles.pickerText}>✦ {activePresetId || presets[0] || "Preset"}</Text></Pressable></View><View style={styles.composer}><Input value={draft} onChangeText={onDraft} placeholder="Write a message…" multiline style={{ flex: 1, maxHeight: layout.composeMaxHeight }} onSubmitEditing={onSend} />{count>0&&<Text style={styles.charCount}>{count}</Text>}<Pressable accessibilityRole="button" accessibilityLabel={busy ? "Stop generation" : "Send message"} onPress={busy ? onStop : onSend} onPressIn={()=>{scale.value=withSpring(.94)}} onPressOut={()=>{scale.value=withSpring(1)}}><Animated.View style={[styles.sendButton,pressStyle,busy&&styles.stopButton,{opacity:!busy&&!draft.trim()?.48:1}]}><Ionicons name={busy ? "stop" : "arrow-up"} size={19} color={colors.white}/></Animated.View></Pressable></View></View>;
});
type OutgoingQueueItem = { chatId: string; text: string; clientMessageId: string };
const styles = StyleSheet.create({ messageRow: { maxWidth: "92%" }, groupStart: { marginTop: 12 }, userRow: { alignSelf: "flex-end" }, assistantRow: { alignSelf: "flex-start" }, inlineTyping: { paddingVertical: 2, paddingRight: 4 }, speakerLabel: { fontFamily: typography.sansMedium, color: colors.alabaster400, fontSize: 11, marginLeft: 4, marginBottom: 1 }, messageContent:{flexDirection:"row",alignItems:"flex-start",gap:4},actionButton:{paddingHorizontal:5,paddingVertical:4},meta:{color:colors.muted,fontFamily:typography.mono,fontSize:9,marginTop:3,marginHorizontal:4}, swipeHint: { color: colors.alabaster400, fontFamily:typography.mono,fontSize:10 },swipeControls:{flexDirection:"row",alignItems:"center",alignSelf:"center",gap:12,marginTop:4}, composerWrap:{borderTopColor:colors.hairline,borderTopWidth:.5,paddingHorizontal:10,paddingTop:7},pickerRow:{flexDirection:"row",gap:7,paddingBottom:6},pickerChip:{borderRadius:radii.pill,backgroundColor:colors.obsidian750,paddingHorizontal:10,paddingVertical:5,maxWidth:150},pickerText:{fontFamily:typography.sansMedium,color:colors.alabaster200,fontSize:11},composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 5, borderWidth:.5,borderColor:colors.hairline,borderRadius:24 },charCount:{fontFamily:typography.mono,fontSize:10,color:colors.muted,paddingBottom:7},sendButton:{width:36,height:36,borderRadius:radii.pill,alignItems:"center",justifyContent:"center",backgroundColor:colors.accent},stopButton:{backgroundColor:colors.danger}, editActions:{flexDirection:"row",justifyContent:"flex-end",gap:8,flexWrap:"wrap"}, editBtn:{minHeight:36,paddingHorizontal:14,borderRadius:radii.pill,alignItems:"center",justifyContent:"center",backgroundColor:colors.obsidian700}, editBtnText:{color:colors.white,fontFamily:typography.sansMedium,fontSize:12}, editPrimary:{backgroundColor:colors.accent}, emptyChat:{alignItems:"center",paddingVertical:48,gap:6,paddingHorizontal:24},emptyChatTitle:{color:colors.white,fontFamily:typography.sansMedium,fontSize:14,textAlign:"center"},emptyChatDetail:{color:colors.alabaster400,fontFamily:typography.sans,fontSize:12,lineHeight:18,textAlign:"center"} });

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
  const [error, setError] = useState<string | null>(null);
  const [failedTarget, setFailedTarget] = useState<ChatMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [editText, setEditText] = useState("");
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [nearLatest, setNearLatest] = useState(true);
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
  const userMessages = useMemo(() => rows.map((m) => ({ role: m.role, content: m.swipes[m.activeSwipeIndex] || m.swipes[0] || "" })), [rows]);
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
  const handleDraft = useCallback((value: string) => setDraft(value), []);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    setNearLatest(contentSize.height - layoutMeasurement.height - contentOffset.y < 96);
  }, []);
  const jumpToLatest = useCallback(() => { listRef.current?.scrollToEnd({ animated: true }); setNearLatest(true); }, []);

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

  async function completeLast(mode: "regenerate" | "continue" | "new", target: ChatMessage | null, opts?: { history?: Array<{ role: "USER" | "ASSISTANT"; content: string }>; nextOrderIndex?: number }) {
    if (busy || !a.user || !chat || !character || !a.online) return;
    setError(null); setBusy(true); setStream("");
    setStreamTarget(target && (mode === "regenerate" || mode === "continue") ? { id: target.id, mode } : null);
    const controller = new AbortController();
    streamAbortRef.current = controller;
    try {
      const history = opts?.history ?? rows.filter((m) => m.orderIndex <= (target?.orderIndex ?? -1)).map((m) => ({ role: m.role, content: m.swipes[m.activeSwipeIndex] || m.swipes[0] || "" }));
      const promptHistory = mode === "continue" || mode === "new" ? history : history.slice(0, -1);
      const samplers = chat.useSamplerOverride ? { ...(a.activePreset || DEFAULT_SAMPLERS), temperature: chat.temperatureOverride, topP: chat.topPOverride, minP: chat.minPOverride, repetitionPenalty: chat.repetitionPenaltyOverride, maxTokens: chat.maxTokensOverride } : a.activePreset || DEFAULT_SAMPLERS;
      const prompt = buildPromptMessages({ writingStyle: a.settings?.writingStyle || "GROUNDED_MODERN", styleOverride: chat.styleOverride, customSystemPrompt: a.settings?.customSystemPrompt || "", character, persona: a.activePersona ? { name: a.activePersona.name, description: a.activePersona.description } : null, memorySummary: chat.memorySummary, pinnedMemories: memories.map((m) => m.text), liveState: chat.liveState, authorsNote: chat.authorsNote, messages: promptHistory, samplers, continueMode: mode === "continue" });
      const res = await fetchWithAppwriteAuthStream("/api/llm/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: prompt.messages, samplers }), signal: controller.signal });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data?.error || `Server returned ${res.status}`); }
      a.applyQuotaHeaders(res.headers);
      const result = await consumeChatSSE(res, (acc) => { if (mountedRef.current && !controller.signal.aborted) setStream(normalizeRoleplayAsterisks(acc, { isStreaming: true })); });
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
    } catch { if (mountedRef.current && !controller.signal.aborted) { if (target) setFailedTarget(target); setError("Yanıt alınamadı. Yeniden deneyebilirsin."); } }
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
  function cancelEdit() { setEditingId(null); setEditText(""); }
  async function saveEdit(msg: ChatMessage, index: number, regenerateAfter: boolean) {
    const clean = editText.trim();
    if (!clean || !a.user || !chat || busy) return;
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
        { text: "Delete", style: "destructive", onPress: () => { if (a.user && chat) void deleteSingleMessage(a.user.uid, chat.id, rows, item.id).then(() => setRows((prev) => prev.filter((m) => m.id !== item.id))).catch((e) => setError(String(e))); } },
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
    actions.push({ text: "Delete", style: "destructive", onPress: () => { if (a.user && chat) void deleteSingleMessage(a.user.uid, chat.id, rows, item.id).then(() => setRows((prev) => prev.filter((m) => m.id !== item.id))).catch((e) => setError(String(e))); } });
    Alert.alert("Message actions", undefined, [...actions, { text: "Cancel", style: "cancel" }]);
  }
  const messageActionsRef = useRef(messageActions);
  messageActionsRef.current = messageActions;
  const stableMessageActions = useCallback((item: ChatMessage) => messageActionsRef.current(item), []);

  const onSwipeMessage = useCallback((message: ChatMessage, dx: number) => {
    if (Math.abs(dx) < 36 || busy || !a.user || !chat) return;
    const index = (message.activeSwipeIndex + (dx < 0 ? 1 : -1) + message.swipes.length) % message.swipes.length;
    void Haptics.selectionAsync();
    const now = Date.now();
    setRows((prev) => prev.map((m) => m.id === message.id ? { ...m, activeSwipeIndex: index, updatedAt: now } : m));
    void updateMessageActiveSwipe(a.user.uid, chat.id, message.id, index, message.swipes.length, rows.at(-1)?.id === message.id ? message.swipes[index] : undefined, now).catch((e) => { if (mountedRef.current) setError(String(e)); });
  }, [busy, a.user, chat, rows]);
  const renderMessageItem = useCallback(({ item, index }: { item: ChatMessage; index: number }) => <MessageRow item={item} text={normalizeRoleplayAsterisks(item.swipes[item.activeSwipeIndex] || item.swipes[0] || "")} mainName={character?.name || "Assistant"} sideAvatars={character?.sideCharacterAvatars} editing={editingId === item.id} editText={editingId === item.id ? editText : ""} busyEdit={busy} streamState={streamTarget?.id === item.id ? streamTarget.mode : undefined} streamText={stream} isGrouped={index > 0 && rows[index - 1]?.role === item.role} onEditText={setEditText} onSaveEdit={(regenerate) => void saveEditRef.current(item, index, regenerate)} onCancelEdit={cancelEdit} onLongPress={stableMessageActions} onSwipe={onSwipeMessage} />, [stableMessageActions, onSwipeMessage, character, editingId, editText, busy, streamTarget, stream, rows]);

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
    setError(null); setDraft(""); setBusy(true);
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let serverAccepted = false;
    try {
      const next = [...userMessages, { role: "USER" as const, content: text }];
      await appendMessage(a.user.uid, chat.id, { role: "USER", content: text, orderIndex: (rows.at(-1)?.orderIndex ?? -1) + 1 });
      const samplers = chat.useSamplerOverride ? { ...(a.activePreset || DEFAULT_SAMPLERS), temperature: chat.temperatureOverride, topP: chat.topPOverride, minP: chat.minPOverride, repetitionPenalty: chat.repetitionPenaltyOverride, maxTokens: chat.maxTokensOverride } : a.activePreset || DEFAULT_SAMPLERS;
      const prompt = buildPromptMessages({ writingStyle: a.settings?.writingStyle || "GROUNDED_MODERN", styleOverride: chat.styleOverride, customSystemPrompt: a.settings?.customSystemPrompt || "", character, persona: a.activePersona ? { name: a.activePersona.name, description: a.activePersona.description } : null, memorySummary: chat.memorySummary, pinnedMemories: memories.map((m) => m.text), liveState: chat.liveState, authorsNote: chat.authorsNote, messages: next, samplers });
      const res = await fetchWithAppwriteAuthStream("/api/llm/chat", { method: "POST", headers: { "Content-Type": "application/json", "X-Norys-Client-Message-ID": stableMessageId, "X-Norys-Chat-ID": chat.id }, body: JSON.stringify({ messages: prompt.messages, samplers }), signal: controller.signal });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data?.error || `Server returned ${res.status}`); }
      serverAccepted = true;
      a.applyQuotaHeaders(res.headers);
      const result = await consumeChatSSE(res, (acc) => { if (mountedRef.current && !controller.signal.aborted) setStream(normalizeRoleplayAsterisks(acc, { isStreaming: true })); });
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
      } else setError(e instanceof Error ? e.message : String(e));
      return false;
    }
    finally { if (streamAbortRef.current === controller) streamAbortRef.current = null; if (mountedRef.current) setBusy(false); }
  }
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  const handleSend = useCallback(() => { const text = draft.trim(); if (!text || busy) return; setDraft(""); void sendMessageRef.current(text); }, [draft, busy]);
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
  async function exportChat(format: "txt" | "html") {
    if (!chat || !character) return;
    const lines = rows.map((m) => `${m.role === "USER" ? a.activePersona?.name || "User" : character.name}\n${m.swipes[m.activeSwipeIndex] || m.swipes[0] || ""}`).join("\n\n");
    const safeTitle = chat.title.replace(/[^a-z0-9-]+/gi, "-").slice(0, 60) || "chat";
    const html = `<!doctype html><meta charset="utf-8"><title>${safeTitle}</title><style>body{font:16px system-ui;max-width:760px;margin:2rem auto;background:${colors.obsidian850};color:${colors.alabaster200}}article{padding:1rem;margin:1rem 0;background:${colors.obsidian750};border-radius:12px;white-space:pre-wrap}</style><h1>${safeTitle}</h1>${rows.map((m) => `<article><b>${m.role === "USER" ? a.activePersona?.name || "User" : character.name}</b><p>${(m.swipes[m.activeSwipeIndex] || m.swipes[0] || "").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\\\"": "&quot;" }[c] || c))}</p></article>`).join("")}`;
    const file = new File(Paths.cache, `${safeTitle}.${format}`);
    await file.write(format === "html" ? html : `${chat.title}\n\n${lines}`);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: `Export ${chat.title}`, mimeType: format === "html" ? "text/html" : "text/plain" });
    else Alert.alert("Export ready", file.uri);
  }
  function confirmDeleteChat() {
    if (!chat || !a.user || busy) return;
    Alert.alert(
      "Delete chat?",
      `This will permanently remove “${chat.title}” and all its messages.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void a.deleteChats([chat.id]).then(() => { if (mountedRef.current) router.back(); }).catch((e) => { if (mountedRef.current) setError(String(e)); });
          },
        },
      ],
    );
  }
  if (!chat || !character) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12, backgroundColor: colors.black }}><Text style={{ color: colors.alabaster200 }}>This chat is unavailable.</Text><Button title="Back to chats" onPress={() => router.back()} /></View>;
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.black }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
    <View style={{ flex: 1, paddingTop: 8 }}>
      <ChatHeader character={character} title={chat.title} tier={a.tierSnapshot} breakdown={contextBreakdown} onBack={() => router.back()} onShowCharacter={() => setCharacterDetail(true)} onRename={() => setRenaming(true)} onDelete={confirmDeleteChat} onExport={() => Alert.alert("Export chat", undefined, [{ text: "TXT", onPress: () => void exportChat("txt") }, { text: "HTML", onPress: () => void exportChat("html") }, { text: "Cancel", style: "cancel" }])} onInspector={() => setInspector(true)} />
      {error && <ErrorNotice message={error} onRetry={failedTarget ? () => { const target = failedTarget; setFailedTarget(null); void completeLast("regenerate", target); } : undefined} retryLabel="Tekrar dene" testID="chat-error" />}
      {messagesReady ? <FlatList ref={listRef} data={rows} keyExtractor={messageKeyExtractor} contentContainerStyle={{ padding: 16 }} renderItem={renderMessageItem} ListEmptyComponent={!busy && !stream ? <View style={styles.emptyChat}><Text style={styles.emptyChatTitle}>Begin your scene with {character.name}</Text><Text style={styles.emptyChatDetail}>Send an opening message below, or send a single space (&quot; &quot;) to let {character.name} continue.</Text></View> : undefined} onScroll={handleScroll} scrollEventThrottle={100} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (nearLatest) listRef.current?.scrollToEnd({ animated: true }); }} /> : <SkeletonRows count={5} />}
      {!!stream && !streamTarget && <View style={{ marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", maxWidth: "88%", backgroundColor: colors.assistantBubble, borderRadius: 18, padding: 13 }}><AppText variant="prose">{stream}<Text style={{color:colors.accent}}>▍</Text></AppText></View>}{busy&&!stream&&!streamTarget&&<View style={{marginHorizontal:16,marginBottom:8,alignSelf:"flex-start",paddingHorizontal:14,paddingVertical:10,borderRadius:18,backgroundColor:colors.assistantBubble}}><ActivityIndicator size="small" color={colors.accent}/></View>}
      {failedTarget && <View style={{ marginHorizontal: 16, marginBottom: 8, alignSelf: "flex-start", backgroundColor: colors.assistantBubble, borderRadius: 18, paddingHorizontal: 13 }}><Pressable testID="chat-stream-retry" accessibilityRole="button" accessibilityLabel="Yanıt alınamadı — tekrar dene" onPress={() => { const target = failedTarget; setFailedTarget(null); void completeLast("regenerate", target); }} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: colors.accentTint, fontSize: 13 }}>Yanıt alınamadı — tekrar dene</Text></Pressable></View>}
      {!nearLatest && <Pressable accessibilityRole="button" accessibilityLabel="Jump to latest message" onPress={jumpToLatest} style={{ position: "absolute", right: 18, bottom: 76, zIndex: 2, backgroundColor: colors.obsidian700, borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: colors.hairlineStrong }}><Text style={{ color: colors.alabaster200, fontSize: 12 }}>↓ Latest</Text></Pressable>}
      <View style={{ paddingBottom: insets.bottom }}>
        <ChatComposer draft={draft} busy={busy} onDraft={handleDraft} onSend={handleSend} onStop={handleStop} persona={a.activePersona?.name || "User"} presets={a.presets.map((p) => p.name)} activePresetId={a.activePreset?.name} onPersona={choosePersona} onPreset={choosePreset} />
      </View>
    </View>
    <CharacterDetailSheet visible={characterDetail} character={character ?? null} onClose={() => setCharacterDetail(false)} />
    <InspectorSheet visible={inspector} onClose={() => setInspector(false)} chat={chat} character={character} messages={userMessages} onSync={syncMemory} breakdown={contextBreakdown} />
    <TextPromptModal visible={renaming} title="Rename chat" placeholder="Conversation title" initialValue={chat.title} confirmLabel="Rename" onCancel={() => setRenaming(false)} onConfirm={async (next) => { const clean = next.trim(); setRenaming(false); if (!clean || clean === chat.title) return; try { await a.renameChat(chat.id, clean); } catch (e) { if (mountedRef.current) setError(String(e)); } }} />
  </KeyboardAvoidingView>;
}
