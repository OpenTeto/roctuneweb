import React, { useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useApp } from "../state/AppContext";
import { AppText, Button, Card, Input, ListRow, SegmentedControl, Sheet, EmptyState } from "../ui";
import { Slider } from "../ui/Slider";
import { colors, typography } from "../theme/tokens";
import { addChatMemory, deleteChatMemory, subscribeChatMemories, updateChatMemory, updateChatOverrides } from "../lib/schema";
import type { ChatMemory, ChatSession } from "../lib/schema";
import { WRITING_STYLE_LABELS, type StyleOverride } from "../lib/llm/config";
import { ContextTokenMeter } from "./ContextTokenMeter";

export function InspectorSheet({ visible, onClose, chat, character, messages, onSync, breakdown }: { breakdown?: import("../lib/llm/config").ContextBreakdown | null;
  visible: boolean; onClose: () => void; chat: ChatSession; character: { name: string; personality?: string; backstory?: string; appearance?: string } | null;
  messages: Array<{ role: "USER" | "ASSISTANT"; content: string }>; onSync: () => Promise<void>;
}) {
  const app = useApp();
  const [memories, setMemories] = useState<ChatMemory[]>([]);
  const [search, setSearch] = useState("");
  const [newMemory, setNewMemory] = useState("");
  const [summary, setSummary] = useState(chat.memorySummary);
  const [note, setNote] = useState(chat.authorsNote);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"memory" | "character" | "style">("memory");
  const userUid = app.user?.uid;
  useEffect(() => {
    if (!visible || !userUid) return;
    return subscribeChatMemories(userUid, chat.id, setMemories, (e) => Alert.alert("Memory", e.message));
  }, [visible, userUid, chat.id]);
  useEffect(() => { setSummary(chat.memorySummary); setNote(chat.authorsNote); }, [chat.id, chat.memorySummary, chat.authorsNote]);
  const filtered = useMemo(() => memories.filter((m) => m.text.toLowerCase().includes(search.toLowerCase())), [memories, search]);
  const updateOverride = async (patch: Parameters<typeof updateChatOverrides>[2]) => {
    if (!app.user) return;
    try { await updateChatOverrides(app.user.uid, chat.id, patch); } catch (e) { Alert.alert("Could not save", String(e)); }
  };
  const saveMemoryFields = async () => {
    if (!app.user) return;
    setBusy(true);
    try { await updateChatMemory(app.user.uid, chat.id, { memorySummary: summary, authorsNote: note }); }
    catch (e) { Alert.alert("Could not save", String(e)); }
    finally { setBusy(false); }
  };
  const addPinned = async () => {
    if (!app.user || !newMemory.trim()) return;
    try { await addChatMemory(app.user.uid, chat.id, newMemory, "USER"); setNewMemory(""); }
    catch (e) { Alert.alert("Could not pin memory", String(e)); }
  };
  const setStyle = (style: StyleOverride) => { void updateOverride({ styleOverride: style }); };
  const effectiveStyle = chat.styleOverride === "INHERIT" ? (app.settings?.writingStyle ?? "GROUNDED_MODERN") : chat.styleOverride;
  return <Sheet visible={visible} onClose={onClose}><View style={{ gap: 13, maxHeight: "88%" }}>
    <View><Text style={{ color: colors.white, fontFamily: typography.sansBold, fontSize: 20 }}>Inspector</Text><View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><AppText variant="mono">{memories.length} pinned · {messages.length} msgs</AppText>{breakdown ? <ContextTokenMeter breakdown={breakdown} /> : null}</View></View>
    <SegmentedControl value={tab} options={[{ value: "memory", label: "Memory" }, { value: "character", label: "Character" }, { value: "style", label: "Style" }]} onChange={setTab} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
      {tab === "memory" ? <>
        <Card><Text style={{ color: colors.alabaster200, fontFamily: typography.sansSemiBold }}>LiveMind</Text><AppText variant="mono">Context {app.tierSnapshot.limits.contextLimit.toLocaleString()} · summary {chat.summaryUpToOrder >= 0 ? `through #${chat.summaryUpToOrder}` : "not summarized"}</AppText><Text style={{ color: colors.alabaster400, fontSize: 12, marginTop: 8 }} numberOfLines={5}>{chat.liveState || "No extracted LiveMind state yet."}</Text><Button title="Sync memory" kind="secondary" busy={busy} onPress={async () => { setBusy(true); try { await onSync(); } catch (e) { Alert.alert("Memory sync failed", String(e)); } finally { setBusy(false); } }} /></Card>
        <Input value={search} onChangeText={setSearch} placeholder="Search pinned memories" />
        {filtered.length === 0 ? <EmptyState title={search ? "No matching memories" : "No pinned memories yet"} detail={search ? "Try a different search." : "Pin a fact to keep it close across the story."} icon="bookmark-outline" /> : filtered.map((m) => <ListRow key={m.id} title={m.text} subtitle={m.source === "AI" ? "Auto-extracted" : "Pinned by you"} icon="trash-outline" destructive onPress={() => Alert.alert("Delete pinned memory?", m.text, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); if (app.user) void deleteChatMemory(app.user.uid, chat.id, m.id); } }])} />)}
        <Input value={newMemory} onChangeText={setNewMemory} placeholder="Add a permanent fact" maxLength={240} /><Button title="Pin memory" disabled={!newMemory.trim()} onPress={() => void addPinned()} />
        <Input label="Story summary" value={summary} onChangeText={setSummary} multiline /><Input label="Author's note" value={note} onChangeText={setNote} multiline maxLength={2000} /><Button title="Save memory notes" busy={busy} onPress={() => void saveMemoryFields()} />
      </> : null}
      {tab === "character" ? <Card><Text style={{ color: colors.white, fontFamily: typography.sansBold, fontSize: 18 }}>{character?.name ?? chat.characterName}</Text>{[character?.personality, character?.backstory, character?.appearance].filter(Boolean).map((x, i) => <AppText key={i} variant="prose">{x}</AppText>)}<Text style={{ color: colors.muted, fontSize: 12 }}>Character edits are managed in Studio.</Text></Card> : null}
      {tab === "style" ? <>
        <Text style={{ color: colors.alabaster300 }}>Chat style override</Text>
        <SegmentedControl value={chat.styleOverride} options={[{ value: "INHERIT", label: "Default" }, { value: "GROUNDED_MODERN", label: "Grounded" }, { value: "CINEMATIC", label: "Cinematic" }, { value: "CUSTOM", label: "Custom" }]} onChange={setStyle} />
        <AppText>Effective: {WRITING_STYLE_LABELS[effectiveStyle]}</AppText>
        <Button title={chat.useSamplerOverride ? "Disable chat sampler overrides" : "Use chat sampler overrides"} kind="secondary" onPress={() => void updateOverride({ useSamplerOverride: !chat.useSamplerOverride })} />
        <Slider label="Temperature" value={chat.temperatureOverride} minimumValue={0} maximumValue={2} step={0.01} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ temperatureOverride: n })} />
        <Slider label="Top-p" value={chat.topPOverride} minimumValue={0} maximumValue={1} step={0.01} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ topPOverride: n })} />
        <Slider label="Min-p" value={chat.minPOverride} minimumValue={0} maximumValue={1} step={0.01} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ minPOverride: n })} />
        <Slider label="Repetition penalty" value={chat.repetitionPenaltyOverride} minimumValue={0.8} maximumValue={2} step={0.01} formatValue={(n) => n.toFixed(2)} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ repetitionPenaltyOverride: n })} />
        <Slider label="Max tokens" value={chat.maxTokensOverride} minimumValue={64} maximumValue={4096} step={16} formatValue={(n) => String(Math.round(n))} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ maxTokensOverride: n })} />
      </> : null}
    </ScrollView>
  </View></Sheet>;
}
