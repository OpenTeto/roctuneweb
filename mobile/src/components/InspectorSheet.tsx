import React, { useEffect, useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useApp } from "../state/AppContext";
import { AppText, Button, Card, Input, SegmentedControl, Sheet, EmptyState } from "../ui";
import { Slider } from "../ui/Slider";
import { colors, motion, radii, typography } from "../theme/tokens";
import {
  addChatMemory,
  deleteChatMemory,
  subscribeChatMemories,
  updateChatMemory,
  updateChatOverrides,
} from "../lib/schema";
import type { CharacterCard, ChatMemory, ChatSession } from "../lib/schema";
import {
  DEFAULT_SAMPLERS,
  parseLiveMindState,
  serializeLiveMindState,
  WRITING_STYLE_LABELS,
  WRITING_STYLE_PROMPTS,
  type NpcProfile,
  type WritingStyle,
} from "../lib/llm/config";
import { fetchWithAppwriteAuth } from "../lib/appwrite/client";
import { pickNpcAvatar, sideCharacterAvatarKey } from "../lib/avatarImage";
import { getSideCharacterAvatar } from "../lib/chat/npcAvatars";
import { NORYS_API_BASE } from "../config";
import { ContextTokenMeter } from "./ContextTokenMeter";

type InspectorMessage = { role: "USER" | "ASSISTANT"; content: string; orderIndex?: number };

const KEEP_RECENT = 6;
const MAX_SIDE_CHARACTERS = 6;
const EMPTY_NPC_DRAFT: NpcProfile = {
  name: "",
  role: "",
  personality: "",
  appearance: "",
  relationship: "",
};

function healthColor(ratio: number) {
  return ratio >= 0.95 ? colors.danger : ratio >= 0.9 ? colors.warning : colors.alabaster400;
}

export function InspectorSheet({
  visible,
  onClose,
  chat,
  character,
  messages,
  onSync,
  breakdown,
  autoMemory,
  autoSummary,
  onToggleAutoMemory,
  onToggleAutoSummary,
}: {
  breakdown?: import("../lib/llm/config").ContextBreakdown | null;
  visible: boolean;
  onClose: () => void;
  chat: ChatSession;
  character: CharacterCard | null;
  messages: InspectorMessage[];
  onSync: () => Promise<void>;
  autoMemory: boolean;
  autoSummary: boolean;
  onToggleAutoMemory: (next: boolean) => void;
  onToggleAutoSummary: (next: boolean) => void;
}) {
  const app = useApp();
  const [memories, setMemories] = useState<ChatMemory[]>([]);
  const [search, setSearch] = useState("");
  const [newMemory, setNewMemory] = useState("");
  const [summary, setSummary] = useState(chat.memorySummary);
  const [note, setNote] = useState(chat.authorsNote);
  const [showNote, setShowNote] = useState(Boolean(chat.authorsNote.trim()));
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [customPrompt, setCustomPrompt] = useState(app.settings?.customSystemPrompt ?? "");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [tab, setTab] = useState<"memory" | "character" | "style">("memory");
  const [showAddNpc, setShowAddNpc] = useState(false);
  const [editingNpcName, setEditingNpcName] = useState<string | null>(null);
  const [npcDraft, setNpcDraft] = useState<NpcProfile>(EMPTY_NPC_DRAFT);
  const [expandedNpcKey, setExpandedNpcKey] = useState<string | null>(null);
  const [npcMemDraft, setNpcMemDraft] = useState<{
    knows: string;
    unknown: string;
    pinned: string;
  }>({ knows: "", unknown: "", pinned: "" });
  const [pickingNpcKey, setPickingNpcKey] = useState<string | null>(null);
  const userUid = app.user?.uid;

  const limits = app.tierSnapshot.limits;
  const locked = !limits.allowInspector;
  const maxPinned = limits.maxPinnedMemories;
  const atPinnedLimit = maxPinned !== null && memories.length >= maxPinned;
  const charName = character?.name ?? chat.characterName;

  useEffect(() => {
    if (!visible || !userUid) return;
    return subscribeChatMemories(userUid, chat.id, setMemories, (e) => Alert.alert("Memory", e.message));
  }, [visible, userUid, chat.id]);
  useEffect(() => {
    setSummary(chat.memorySummary);
    setNote(chat.authorsNote);
    setShowNote(Boolean(chat.authorsNote.trim()));
  }, [chat.id, chat.memorySummary, chat.authorsNote]);
  useEffect(() => {
    setCustomPrompt(app.settings?.customSystemPrompt ?? "");
  }, [app.settings?.customSystemPrompt]);

  const filtered = useMemo(
    () => memories.filter((m) => m.text.toLowerCase().includes(search.toLowerCase())),
    [memories, search],
  );

  const effectiveStyle: WritingStyle =
    chat.styleOverride === "INHERIT"
      ? app.settings?.writingStyle ?? "GROUNDED_MODERN"
      : chat.styleOverride;
  const isChatStyleOverride = chat.styleOverride !== "INHERIT";

  const updateOverride = async (patch: Parameters<typeof updateChatOverrides>[2]) => {
    if (!app.user) return;
    try {
      await updateChatOverrides(app.user.uid, chat.id, patch);
    } catch (e) {
      Alert.alert("Could not save", String(e));
    }
  };

  const isDirty = summary !== chat.memorySummary || note !== chat.authorsNote;

  const saveMemoryFields = async () => {
    if (!app.user) return;
    setSaving(true);
    try {
      await updateChatMemory(app.user.uid, chat.id, { memorySummary: summary, authorsNote: note });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
    } catch (e) {
      Alert.alert("Could not save", String(e));
    } finally {
      setSaving(false);
    }
  };

  const summarizeOlder = async () => {
    if (!app.user) return;
    const cutoff = chat.summaryUpToOrder ?? -1;
    const active = messages
      .map((m, i) => ({ ...m, orderIndex: m.orderIndex ?? i }))
      .filter((m) => m.orderIndex > cutoff && m.content.trim().length > 0);
    if (active.length <= KEEP_RECENT) {
      setSummaryError(`Need more than ${KEEP_RECENT} messages in live context to compact`);
      return;
    }
    const toSummarize = active.slice(0, -KEEP_RECENT);
    const newCutoff = toSummarize[toSummarize.length - 1].orderIndex;
    setSaving(true);
    setSummaryError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          existingSummary: summary,
          characterName: charName,
          userName: app.activePersona?.name || "User",
          pinnedMemories: memories.map((m) => m.text),
          liveState: chat.liveState,
          messages: toSummarize.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setSummary(data.summary);
      await updateChatMemory(app.user.uid, chat.id, { memorySummary: data.summary, summaryUpToOrder: newCutoff });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "Summarization failed");
    } finally {
      setSaving(false);
    }
  };

  const addPinned = async () => {
    if (!app.user || !newMemory.trim() || atPinnedLimit) return;
    setBusy(true);
    try {
      await addChatMemory(app.user.uid, chat.id, newMemory.trim(), "USER");
      setNewMemory("");
    } catch (e) {
      Alert.alert("Could not pin memory", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSelectStyle = (style: WritingStyle) => {
    if (style === "CUSTOM" && !limits.allowCustomSystemPrompt) {
      handleViewPlans();
      return;
    }
    if (isChatStyleOverride) void updateOverride({ styleOverride: style });
    else void app.updateSettings({ writingStyle: style }).catch((e) => Alert.alert("Could not save", String(e)));
  };

  const handleViewPlans = () => {
    Alert.alert(
      "View plans",
      "Plans and billing are managed on the web app. Your plan here always reflects your account.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Open plans", onPress: () => void Linking.openURL(`${NORYS_API_BASE}/subscribe`) },
      ],
    );
  };

  const saveCustomPrompt = async () => {
    setSaving(true);
    try {
      await app.updateSettings({ customSystemPrompt: customPrompt });
    } catch (e) {
      Alert.alert("Could not save", String(e));
    } finally {
      setSaving(false);
    }
  };

  const resetSamplers = () => {
    if (chat.useSamplerOverride) {
      void updateOverride({
        temperatureOverride: DEFAULT_SAMPLERS.temperature,
        minPOverride: DEFAULT_SAMPLERS.minP,
        topPOverride: DEFAULT_SAMPLERS.topP,
        repetitionPenaltyOverride: DEFAULT_SAMPLERS.repetitionPenalty,
        maxTokensOverride: DEFAULT_SAMPLERS.maxTokens,
      });
    } else {
      void app.updateSamplers(DEFAULT_SAMPLERS).catch((e) => Alert.alert("Could not save", String(e)));
    }
  };

  const liveMind = useMemo(() => parseLiveMindState(chat.liveState), [chat.liveState]);
  const liveMindCount =
    liveMind.charKnows.length + liveMind.unknownToChar.length + liveMind.characters.length;

  /** Web ChatView `handleUpdateLiveState`: serialize the whole LiveMind state. */
  const updateLiveState = async (next: Parameters<typeof serializeLiveMindState>[0]) => {
    if (!app.user) return;
    try {
      await updateChatMemory(app.user.uid, chat.id, {
        liveState: serializeLiveMindState(next),
      });
    } catch (e) {
      Alert.alert("Could not save", String(e));
    }
  };

  /** Web InspectorPanel `updateSingleNpc`. */
  /** Web InspectorPanel NPC avatar input: pick → 128px JPEG → chat.sideCharacterAvatars. */
  const handlePickNpcAvatar = async (npcName: string) => {
    if (!app.user || pickingNpcKey) return;
    const key = sideCharacterAvatarKey(npcName);
    if (!key) return;
    setPickingNpcKey(key);
    try {
      const res = await pickNpcAvatar();
      if (res.status === "ok") {
        await updateChatMemory(app.user.uid, chat.id, {
          sideCharacterAvatars: {
            ...(chat.sideCharacterAvatars ?? {}),
            [key]: res.dataUrl,
          },
        });
      } else if (res.status !== "cancelled") {
        Alert.alert("Avatar", res.message);
      }
    } catch (e) {
      Alert.alert("Could not save", String(e));
    } finally {
      setPickingNpcKey(null);
    }
  };

  const updateSingleNpc = async (targetName: string, updater: (npc: NpcProfile) => NpcProfile) => {
    const targetKey = targetName.toLowerCase();
    await updateLiveState({
      ...liveMind,
      characters: liveMind.characters.map((c) =>
        c.name.toLowerCase() === targetKey ? updater(c) : c
      ),
      updatedAt: Date.now(),
    });
  };

  /** Web InspectorPanel `handleSaveNpcProfile`: same clamps and memory preservation. */
  const handleSaveNpcProfile = async () => {
    const cleanName = npcDraft.name.trim();
    if (!cleanName) return;
    const matchKey = (editingNpcName ?? cleanName).toLowerCase();
    const existing = liveMind.characters.find((c) => c.name.toLowerCase() === matchKey);
    const cleanRel = (npcDraft.relationship ?? "").trim().slice(0, 120);
    const profile: NpcProfile = {
      name: cleanName.slice(0, 36),
      role: npcDraft.role.trim().slice(0, 60),
      personality: npcDraft.personality.trim().slice(0, 140),
      appearance: npcDraft.appearance.trim().slice(0, 100),
      ...(cleanRel ? { relationship: cleanRel } : {}),
      ...(existing?.knows && existing.knows.length > 0 ? { knows: existing.knows } : {}),
      ...(existing?.unknown && existing.unknown.length > 0 ? { unknown: existing.unknown } : {}),
      ...(existing?.pinned && existing.pinned.length > 0 ? { pinned: existing.pinned } : {}),
    };
    const nextChars = existing
      ? liveMind.characters.map((c) =>
          c.name.toLowerCase() === matchKey ? profile : c
        )
      : [...liveMind.characters, profile].slice(0, MAX_SIDE_CHARACTERS);
    await updateLiveState({
      ...liveMind,
      characters: nextChars,
      updatedAt: Date.now(),
    });
    setShowAddNpc(false);
    setEditingNpcName(null);
    setNpcDraft(EMPTY_NPC_DRAFT);
  };

  const usageRatio = breakdown ? breakdown.totalTokens / Math.max(1, breakdown.contextLimit) : 0;
  const usagePct = Math.min(100, Math.round(usageRatio * 100));

  if (locked) {
    const dailyLimit = app.tierSnapshot.dailyLimit ?? 35;
    const remaining = app.tierSnapshot.remaining ?? dailyLimit;
    const rows = [
      "Longer replies",
      "Pinned facts & secrets",
      "Long-term summaries",
      "Longer story memory",
      "Custom prompt & controls",
    ];
    return (
      <Sheet visible={visible} onClose={onClose}>
        <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 12 }}>
          <Text style={{ color: colors.white, fontFamily: typography.sansSemiBold, fontSize: 20 }}>Inspector</Text>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: colors.alabaster400, fontSize: 12 }}>Daily messages</Text>
              <Text style={{ color: colors.alabaster250, fontSize: 12, fontFamily: typography.sansMedium }}>{app.tierSnapshot.label}</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
              <Text style={{ color: remaining === 0 ? colors.danger : colors.white, fontFamily: typography.sansBold, fontSize: 28 }}>{remaining}</Text>
              <Text style={{ color: colors.alabaster400, fontSize: 13 }}>of {dailyLimit} left today</Text>
            </View>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.obsidian700, overflow: "hidden" }}>
              <View style={{ height: "100%", width: `${(remaining / Math.max(1, dailyLimit)) * 100}%`, backgroundColor: colors.frost }} />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: colors.alabaster400, fontSize: 11.5 }}>{app.tierSnapshot.dailyMsgCount} used</Text>
              <Text style={{ color: colors.alabaster400, fontSize: 11.5 }}>Resets 00:00 UTC</Text>
            </View>
          </Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="lock-closed" size={13} color={colors.alabaster400} />
            <Text style={{ color: colors.alabaster400, fontSize: 12 }}>Inspector locked</Text>
          </View>
          <View style={{ gap: 4 }}>
            <Text style={{ color: colors.white, fontFamily: typography.sansSemiBold, fontSize: 18 }}>Unlock story memory</Text>
            <Text style={{ color: colors.alabaster400, fontSize: 13, lineHeight: 19 }}>
              Pin lasting facts, keep long-term summaries, and customize writing controls.
            </Text>
          </View>
          <Card style={{ padding: 0 }}>
            {rows.map((label, i) => (
              <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.hairline }}>
                <Text style={{ color: colors.alabaster200, fontSize: 13 }}>{label}</Text>
                <Text style={{ color: colors.alabaster400, fontSize: 12 }}>Upgrade</Text>
              </View>
            ))}
          </Card>
          <Button title="View plans" onPress={handleViewPlans} />
          <Text style={{ color: colors.alabaster400, fontSize: 11.5, textAlign: "center" }}>
            Free includes 35 short messages/day and standard memory
          </Text>
        </ScrollView>
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <KeyboardAvoidingView style={st.kav} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ gap: 12, maxHeight: "88%" }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: colors.white, fontFamily: typography.sansBold, fontSize: 20 }}>Inspector</Text>
          {breakdown ? <ContextTokenMeter breakdown={breakdown} /> : null}
        </View>

        {breakdown ? (
          <View style={{ backgroundColor: colors.obsidian800, borderRadius: radii.input, paddingHorizontal: 12, paddingVertical: 8, gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ color: colors.alabaster400, fontSize: 11.5 }}>Context</Text>
                {breakdown.droppedCount > 0 ? (
                  <Text style={{ color: colors.accent, fontSize: 10, backgroundColor: "rgba(10,132,255,0.15)", borderRadius: radii.pill, paddingHorizontal: 6, paddingVertical: 1 }}>
                    {breakdown.droppedCount} trimmed
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontFamily: typography.mono, fontSize: 11, color: healthColor(usageRatio) }}>
                {breakdown.totalTokens.toLocaleString()} / {breakdown.contextLimit.toLocaleString()} tok · {usagePct}%
              </Text>
            </View>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.obsidian700, flexDirection: "row", overflow: "hidden" }}>
              <View style={{ width: `${Math.min(100, (breakdown.systemTokens / Math.max(1, breakdown.contextLimit)) * 100)}%`, height: "100%", backgroundColor: colors.accent }} />
              <View style={{ width: `${Math.min(100, (breakdown.memoryTokens / Math.max(1, breakdown.contextLimit)) * 100)}%`, height: "100%", backgroundColor: colors.alabaster300 }} />
              <View style={{ width: `${Math.min(100, (breakdown.historyTokens / Math.max(1, breakdown.contextLimit)) * 100)}%`, height: "100%", backgroundColor: colors.success }} />
            </View>
          </View>
        ) : null}

        <SegmentedControl
          value={tab}
          options={[
            { value: "memory", label: "Memory" },
            { value: "character", label: "Side chars" },
            { value: "style", label: "Style" },
          ]}
          onChange={setTab}
        />

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 20 }}>
          {tab === "memory" ? (
            <>
              {/* Shared pinned */}
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
                  <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>
                    Shared pinned ({memories.length}
                    {maxPinned !== null ? ` / ${maxPinned}` : ""})
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Sync memory"
                    disabled={busy || messages.length === 0}
                    hitSlop={8}
                    onPress={async () => {
                      setBusy(true);
                      try {
                        await onSync();
                      } catch (e) {
                        Alert.alert("Memory sync failed", String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Text style={{ color: colors.accent, fontFamily: typography.sansMedium, fontSize: 12 }}>{busy ? "Syncing…" : "Sync"}</Text>
                  </Pressable>
                </View>
                {memories.length === 0 ? (
                  <Card>
                    <Text style={{ color: colors.alabaster400, fontSize: 12.5, lineHeight: 18 }}>
                      No pinned facts yet. Add permanent notes below or let Auto sync extract them.
                    </Text>
                  </Card>
                ) : (
                  <View style={{ backgroundColor: colors.obsidian800, borderRadius: radii.card, overflow: "hidden" }}>
                    {filtered.length === 0 ? (
                      <EmptyState title="No matching memories" detail="Try a different search." icon="bookmark-outline" />
                    ) : (
                      filtered.map((m, i) => (
                        <View key={m.id} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.hairline }}>
                          <Text style={{ fontSize: 10, fontFamily: typography.mono, color: m.source === "AI" ? colors.accent : colors.alabaster400, marginTop: 2 }}>
                            {m.source === "AI" ? "AI" : "YOU"}
                          </Text>
                          <Text style={{ flex: 1, color: colors.alabaster200, fontSize: 12.5, lineHeight: 18 }}>{m.text}</Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Delete pinned memory: ${m.text}`}
                            hitSlop={10}
                            onPress={() =>
                              Alert.alert("Delete pinned memory?", m.text, [
                                { text: "Cancel", style: "cancel" },
                                {
                                  text: "Delete",
                                  style: "destructive",
                                  onPress: () => {
                                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                                    if (app.user) void deleteChatMemory(app.user.uid, chat.id, m.id).catch((e) => Alert.alert("Could not delete", String(e)));
                                  },
                                },
                              ])
                            }
                          >
                            <Ionicons name="close" size={15} color={colors.alabaster400} />
                          </Pressable>
                        </View>
                      ))
                    )}
                    {atPinnedLimit ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={handleViewPlans}
                        style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.hairline }}
                      >
                        <Text style={{ color: colors.alabaster300, fontSize: 12 }}>{maxPinned}/{maxPinned} limit reached · Shinobi unlocks unlimited</Text>
                        <Ionicons name="lock-closed" size={14} color={colors.alabaster400} />
                      </Pressable>
                    ) : null}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.hairline }}>
                      <Input
                        value={newMemory}
                        onChangeText={setNewMemory}
                        placeholder="Add permanent fact…"
                        maxLength={240}
                        editable={!atPinnedLimit}
                        accessibilityLabel="Add permanent fact"
                        style={{ flex: 1, minHeight: 40 }}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Add pinned memory"
                        disabled={busy || !newMemory.trim() || atPinnedLimit}
                        hitSlop={8}
                        onPress={() => void addPinned()}
                        style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: busy || !newMemory.trim() || atPinnedLimit ? colors.obsidian700 : colors.accent, alignItems: "center", justifyContent: "center" }}
                      >
                        <Ionicons name="add" size={18} color={colors.white} />
                      </Pressable>
                    </View>
                  </View>
                )}
                {memories.length > 0 ? (
                  <Input value={search} onChangeText={setSearch} placeholder="Search pinned memories" accessibilityLabel="Search pinned memories" />
                ) : null}
              </View>

              {/* Long-term summary */}
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
                  <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>
                    Long-term summary
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Summarize older messages"
                    disabled={saving || messages.length <= KEEP_RECENT}
                    hitSlop={8}
                    onPress={() => void summarizeOlder()}
                  >
                    <Text style={{ color: saving || messages.length <= KEEP_RECENT ? colors.muted : colors.accent, fontFamily: typography.sansMedium, fontSize: 12 }}>
                      {saving ? "Summarizing…" : "Summarize"}
                    </Text>
                  </Pressable>
                </View>
                <Card style={{ gap: 8 }}>
                  {summaryError ? <Text style={{ color: colors.danger, fontSize: 12 }}>{summaryError}</Text> : null}
                  <Input
                    value={summary}
                    onChangeText={setSummary}
                    placeholder="Key plot events, locations, and relationship state…"
                    multiline
                    maxLength={12000}
                    accessibilityLabel="Long-term summary"
                    style={{ minHeight: 84, textAlignVertical: "top" }}
                  />
                  {(chat.summaryUpToOrder ?? -1) >= 0 ? (
                    <Text style={{ color: colors.alabaster400, fontSize: 11, borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 6 }}>
                      Older messages compacted into summary; recent messages stay in live context. Clear summary to restore all.
                    </Text>
                  ) : null}
                </Card>
              </View>

              {/* LiveMind readout (web: Side chars tab) */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4, paddingHorizontal: 4 }}>
                  LiveMind ({liveMindCount})
                </Text>
                <Card style={{ gap: 10 }}>
                  {liveMindCount === 0 ? (
                    <Text style={{ color: colors.muted, fontSize: 12.5, lineHeight: 18, fontStyle: "italic" }}>
                      No extracted LiveMind state yet.
                    </Text>
                  ) : (
                    <>
                      {liveMind.charKnows.length > 0 ? (
                        <View style={{ gap: 4 }}>
                          <Text style={{ color: colors.success, fontSize: 11, fontFamily: typography.sansMedium }}>
                            Only {charName} knows ({liveMind.charKnows.length})
                          </Text>
                          {liveMind.charKnows.map((item) => (
                            <Text key={item} style={{ color: colors.alabaster200, fontSize: 12.5, lineHeight: 18 }}>• {item}</Text>
                          ))}
                        </View>
                      ) : null}
                      {liveMind.unknownToChar.length > 0 ? (
                        <View style={{ gap: 4 }}>
                          <Text style={{ color: colors.warning, fontSize: 11, fontFamily: typography.sansMedium }}>
                            Unknown to {charName} ({liveMind.unknownToChar.length})
                          </Text>
                          {liveMind.unknownToChar.map((item) => (
                            <Text key={item} style={{ color: colors.alabaster200, fontSize: 12.5, lineHeight: 18 }}>• {item}</Text>
                          ))}
                        </View>
                      ) : null}
                      {liveMind.characters.length > 0 ? (
                        <View style={{ gap: 4 }}>
                          <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium }}>
                            Side characters ({liveMind.characters.length})
                          </Text>
                          {liveMind.characters.map((npc) => (
                            <Text key={npc.name} style={{ color: colors.alabaster200, fontSize: 12.5, lineHeight: 18 }}>
                              {npc.name}{npc.role ? ` · ${npc.role}` : ""}{npc.personality ? ` — ${npc.personality}` : ""}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                      <Text style={{ color: colors.muted, fontSize: 11 }}>
                        Extracted on sync. Full side-character management lives in the Side
                        chars tab.
                      </Text>
                    </>
                  )}
                </Card>
              </View>

              {/* Author's note (collapsible, dot when filled) */}
              <View style={{ gap: 6 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Author's note"
                  accessibilityState={{ expanded: showNote }}
                  hitSlop={6}
                  onPress={() => setShowNote((v) => !v)}
                  style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>
                      Author&apos;s note
                    </Text>
                    {note.trim() ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} /> : null}
                  </View>
                  <AccordionChevron open={showNote} />
                </Pressable>
                {showNote ? (
                  <Card>
                    <Input
                      value={note}
                      onChangeText={setNote}
                      placeholder="Scene direction injected near the end of context…"
                      multiline
                      maxLength={2000}
                      accessibilityLabel="Author's note"
                      style={{ minHeight: 64, textAlignVertical: "top", backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0 }}
                    />
                  </Card>
                ) : null}
              </View>

              {/* Automation */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4, paddingHorizontal: 4 }}>
                  Automation
                </Text>
                <Card style={{ padding: 0 }}>
                  {[
                    { key: "memory", title: "Auto-sync memory & mind", subtitle: "Updates every 2 turns", value: autoMemory, set: onToggleAutoMemory },
                    { key: "summary", title: "Auto-summarize at 90%", subtitle: "Compresses older history", value: autoSummary, set: onToggleAutoSummary },
                  ].map((row, i) => (
                    <Pressable
                      key={row.key}
                      accessibilityRole="switch"
                      accessibilityLabel={row.title}
                      accessibilityState={{ checked: row.value }}
                      onPress={() => row.set(!row.value)}
                      style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.hairline }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.white, fontSize: 13.5 }}>{row.title}</Text>
                        <Text style={{ color: colors.alabaster400, fontSize: 11 }}>{row.subtitle}</Text>
                      </View>
                      <View style={{ width: 42, height: 25, borderRadius: 13, backgroundColor: row.value ? colors.success : colors.obsidian600, justifyContent: "center", paddingHorizontal: 2 }}>
                        <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: colors.white, alignSelf: row.value ? "flex-end" : "flex-start" }} />
                      </View>
                    </Pressable>
                  ))}
                </Card>
              </View>

              {isDirty || savedFlash || saving ? (
                <Button title={savedFlash ? "Saved" : "Save summary & note"} busy={saving} onPress={() => void saveMemoryFields()} />
              ) : null}
            </>
          ) : null}

          {tab === "character" ? (
            <>
              <Card style={{ gap: 10 }}>
                <Text style={{ color: colors.white, fontFamily: typography.sansBold, fontSize: 18 }}>{charName}</Text>
                {character?.tagline ? <Text style={{ color: colors.accentTint, fontSize: 12 }}>{character.tagline}</Text> : null}
                {[
                  ["Personality", character?.personality],
                  ["Scenario", character?.scenario],
                  ["Backstory", character?.backstory],
                  ["Appearance", character?.appearance],
                  ["First message", character?.firstMessage],
                  ["Example dialogue", character?.exampleDialogues],
                ]
                  .filter(([, v]) => Boolean(v && String(v).trim()))
                  .map(([label, v]) => (
                    <View key={label} style={{ gap: 2 }}>
                      <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</Text>
                      <AppText variant="prose">{String(v)}</AppText>
                    </View>
                  ))}
                <Text style={{ color: colors.muted, fontSize: 12 }}>Character card fields are read-only here — edit them in Studio.</Text>
              </Card>

              {/* LiveMind side characters — web InspectorPanel Side chars tab */}
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 }}>
                  <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>
                    Side characters ({liveMind.characters.length})
                  </Text>
                  {liveMind.characters.length < MAX_SIDE_CHARACTERS ? (
                    <Pressable
                      testID="inspector-npc-add"
                      accessibilityRole="button"
                      accessibilityLabel={showAddNpc && !editingNpcName ? "Cancel adding side character" : "Add side character"}
                      hitSlop={8}
                      onPress={() => {
                        if (showAddNpc && !editingNpcName) {
                          setShowAddNpc(false);
                        } else {
                          setEditingNpcName(null);
                          setNpcDraft(EMPTY_NPC_DRAFT);
                          setShowAddNpc(true);
                        }
                      }}
                    >
                      <Text style={{ color: colors.accent, fontFamily: typography.sansSemiBold, fontSize: 12 }}>
                        {showAddNpc && !editingNpcName ? "Cancel" : "Add"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                {showAddNpc ? (
                  <Card style={{ gap: 8 }}>
                    <Text style={{ color: colors.white, fontSize: 12, fontFamily: typography.sansSemiBold }}>
                      {editingNpcName ? `Edit ${editingNpcName}` : "New side character"}
                    </Text>
                    <Input
                      value={npcDraft.name}
                      onChangeText={(v) => setNpcDraft((d) => ({ ...d, name: v }))}
                      placeholder="Name (e.g. Sakura)"
                      maxLength={36}
                      testID="inspector-npc-name"
                    />
                    <Input
                      value={npcDraft.role}
                      onChangeText={(v) => setNpcDraft((d) => ({ ...d, role: v }))}
                      placeholder="Role (e.g. roommate)"
                      maxLength={60}
                      testID="inspector-npc-role"
                    />
                    <Input
                      value={npcDraft.personality}
                      onChangeText={(v) => setNpcDraft((d) => ({ ...d, personality: v }))}
                      placeholder="Personality & voice…"
                      maxLength={140}
                      testID="inspector-npc-personality"
                    />
                    <Input
                      value={npcDraft.appearance}
                      onChangeText={(v) => setNpcDraft((d) => ({ ...d, appearance: v }))}
                      placeholder="Look / appearance (optional)…"
                      maxLength={100}
                      testID="inspector-npc-appearance"
                    />
                    <Input
                      value={npcDraft.relationship ?? ""}
                      onChangeText={(v) => setNpcDraft((d) => ({ ...d, relationship: v }))}
                      placeholder="Relationship / dynamic (optional)…"
                      maxLength={120}
                      testID="inspector-npc-relationship"
                    />
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Cancel side character"
                        hitSlop={6}
                        onPress={() => {
                          setShowAddNpc(false);
                          setEditingNpcName(null);
                          setNpcDraft(EMPTY_NPC_DRAFT);
                        }}
                        style={{ minHeight: 32, paddingHorizontal: 12, justifyContent: "center" }}
                      >
                        <Text style={{ color: colors.alabaster400, fontSize: 12.5 }}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        testID="inspector-npc-save"
                        accessibilityRole="button"
                        accessibilityLabel={editingNpcName ? "Update side character" : "Save side character"}
                        accessibilityState={{ disabled: !npcDraft.name.trim() }}
                        disabled={!npcDraft.name.trim()}
                        onPress={() => void handleSaveNpcProfile()}
                        style={{
                          minHeight: 32,
                          paddingHorizontal: 16,
                          borderRadius: radii.pill,
                          backgroundColor: colors.accent,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: npcDraft.name.trim() ? 1 : 0.5,
                        }}
                      >
                        <Text style={{ color: colors.white, fontSize: 12.5, fontFamily: typography.sansSemiBold }}>
                          {editingNpcName ? "Update" : "Save"}
                        </Text>
                      </Pressable>
                    </View>
                  </Card>
                ) : null}

                {liveMind.characters.length === 0 && !showAddNpc ? (
                  <Card style={{ alignItems: "center", gap: 6, paddingVertical: 24 }}>
                    <Ionicons name="people-outline" size={22} color={colors.alabaster400} />
                    <Text style={{ color: colors.white, fontSize: 13.5, fontFamily: typography.sansSemiBold }}>
                      No side characters yet
                    </Text>
                    <Text style={{ color: colors.alabaster400, fontSize: 12, lineHeight: 17, textAlign: "center" }}>
                      Profiles are created automatically when someone new enters the scene, or add one manually.
                    </Text>
                  </Card>
                ) : (
                  liveMind.characters.map((npc) => {
                    const npcKey = npc.name.toLowerCase();
                    const isExpanded = expandedNpcKey === npcKey;
                    const knowsList = npc.knows ?? [];
                    const unknownList = npc.unknown ?? [];
                    const pinnedList = npc.pinned ?? [];
                    const memCount = knowsList.length + unknownList.length + pinnedList.length;
                    return (
                      <Card key={npc.name} style={{ gap: 6, padding: 0 }}>
                        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14 }}>
                          <Pressable
                            testID={`inspector-npc-avatar-${npc.name}`}
                            accessibilityRole="button"
                            accessibilityLabel={`Upload avatar for ${npc.name}`}
                            accessibilityState={{ busy: pickingNpcKey === npcKey }}
                            hitSlop={6}
                            onPress={() => void handlePickNpcAvatar(npc.name)}
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 16,
                              overflow: "hidden",
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: colors.obsidian600,
                            }}
                          >
                            {(() => {
                              const img = getSideCharacterAvatar(chat.sideCharacterAvatars, npc.name);
                              return img ? (
                                <Image
                                  source={{ uri: img }}
                                  alt={npc.name}
                                  accessibilityLabel={npc.name}
                                  style={{ width: 32, height: 32 }}
                                />
                              ) : (
                                <Text style={{ color: colors.alabaster200, fontSize: 11, fontFamily: typography.sansSemiBold }}>
                                  {npc.name.trim().slice(0, 2).toUpperCase()}
                                </Text>
                              );
                            })()}
                          </Pressable>
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Text style={{ color: colors.white, fontSize: 14, fontFamily: typography.sansSemiBold }} numberOfLines={1}>
                              {npc.name}
                            </Text>
                            {npc.role ? (
                              <Text style={{ color: colors.alabaster400, fontSize: 11.5 }} numberOfLines={1}>{npc.role}</Text>
                            ) : null}
                            {npc.personality ? (
                              <Text style={{ color: colors.alabaster200, fontSize: 12.5, lineHeight: 17 }}>{npc.personality}</Text>
                            ) : null}
                            {npc.appearance ? (
                              <Text style={{ color: colors.alabaster400, fontSize: 11.5, lineHeight: 16 }}>{`Look: ${npc.appearance}`}</Text>
                            ) : null}
                            {npc.relationship ? (
                              <Text style={{ color: colors.alabaster250, fontSize: 11.5, lineHeight: 16 }}>{`Dynamic: ${npc.relationship}`}</Text>
                            ) : null}
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center" }}>
                            <Pressable
                              testID={`inspector-npc-edit-${npc.name}`}
                              accessibilityRole="button"
                              accessibilityLabel={`Edit ${npc.name}`}
                              hitSlop={6}
                              onPress={() => {
                                setEditingNpcName(npc.name);
                                setNpcDraft({
                                  name: npc.name,
                                  role: npc.role,
                                  personality: npc.personality,
                                  appearance: npc.appearance,
                                  relationship: npc.relationship ?? "",
                                });
                                setShowAddNpc(true);
                              }}
                              style={{ paddingHorizontal: 6, paddingVertical: 4 }}
                            >
                              <Text style={{ color: colors.alabaster400, fontSize: 12 }}>Edit</Text>
                            </Pressable>
                            <Pressable
                              testID={`inspector-npc-remove-${npc.name}`}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove ${npc.name}`}
                              hitSlop={6}
                              onPress={() => {
                                if (isExpanded) setExpandedNpcKey(null);
                                void updateLiveState({
                                  ...liveMind,
                                  characters: liveMind.characters.filter((c) => c.name !== npc.name),
                                  updatedAt: Date.now(),
                                });
                              }}
                              style={{ paddingHorizontal: 6, paddingVertical: 4 }}
                            >
                              <Text style={{ color: colors.danger, fontSize: 12 }}>Remove</Text>
                            </Pressable>
                          </View>
                        </View>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Memory and secrets for ${npc.name}`}
                          accessibilityState={{ expanded: isExpanded }}
                          onPress={() => {
                            if (isExpanded) {
                              setExpandedNpcKey(null);
                            } else {
                              setExpandedNpcKey(npcKey);
                              setNpcMemDraft({ knows: "", unknown: "", pinned: "" });
                            }
                          }}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderTopWidth: 1,
                            borderTopColor: colors.hairline,
                          }}
                        >
                          <Text
                            style={{
                              color: isExpanded ? colors.accentTint : colors.alabaster300,
                              fontSize: 11,
                              fontFamily: typography.sansMedium,
                              textTransform: "uppercase",
                              letterSpacing: 0.4,
                            }}
                          >
                            {memCount > 0 ? `Memory & secrets · ${memCount}` : "Memory & secrets"}
                          </Text>
                          <AccordionChevron open={isExpanded} />
                        </Pressable>

                        {isExpanded ? (
                          <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline }}>
                            {([
                              {
                                key: "knows" as const,
                                label: `Knows privately (${knowsList.length})`,
                                items: knowsList,
                                tone: colors.success,
                                placeholder: `Only ${npc.name} knows…`,
                              },
                              {
                                key: "unknown" as const,
                                label: `Unknown to ${npc.name} (${unknownList.length})`,
                                items: unknownList,
                                tone: colors.warning,
                                placeholder: `Hidden from ${npc.name}…`,
                              },
                              {
                                key: "pinned" as const,
                                label: `Pinned for ${npc.name} (${pinnedList.length})`,
                                items: pinnedList,
                                tone: colors.accent,
                                placeholder: `Lasting fact for ${npc.name}…`,
                              },
                            ]).map((section) => (
                              <View
                                key={section.key}
                                style={{
                                  gap: 8,
                                  padding: 12,
                                  borderTopWidth: section.key === "knows" ? 0 : 1,
                                  borderTopColor: colors.hairline,
                                }}
                              >
                                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: section.tone }} />
                                  <Text style={{ color: section.tone, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>
                                    {section.label}
                                  </Text>
                                </View>
                                {section.items.length > 0 ? (
                                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                                    {section.items.map((item) => (
                                      <View key={item} style={st.chip}>
                                        <Text style={st.chipText} numberOfLines={2}>
                                          {item}
                                        </Text>
                                        <Pressable
                                          testID={`inspector-npc-${npc.name}-${section.key}-remove`}
                                          accessibilityRole="button"
                                          accessibilityLabel={`Remove ${section.key}: ${item}`}
                                          hitSlop={8}
                                          onPress={() =>
                                            void updateSingleNpc(npc.name, (c) => ({
                                              ...c,
                                              [section.key]: (c[section.key] ?? []).filter((x) => x !== item),
                                            }))
                                          }
                                          style={st.chipX}
                                        >
                                          <Ionicons name="close" size={12} color={colors.alabaster300} />
                                        </Pressable>
                                      </View>
                                    ))}
                                  </View>
                                ) : (
                                  <Text style={{ color: colors.muted, fontSize: 11.5 }}>None yet</Text>
                                )}
                                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                                  <Input
                                    value={npcMemDraft[section.key]}
                                    onChangeText={(v) =>
                                      setNpcMemDraft((d) => ({ ...d, [section.key]: v }))
                                    }
                                    placeholder={section.placeholder}
                                    maxLength={160}
                                    style={{ flex: 1, minHeight: 36, backgroundColor: colors.obsidian700 }}
                                  />
                                  <Pressable
                                    testID={`inspector-npc-${npc.name}-${section.key}-add`}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Add ${section.key} for ${npc.name}`}
                                    accessibilityState={{ disabled: !npcMemDraft[section.key].trim() }}
                                    disabled={!npcMemDraft[section.key].trim()}
                                    onPress={() => {
                                      const clean = npcMemDraft[section.key].trim().slice(0, 160);
                                      if (!clean) return;
                                      void updateSingleNpc(npc.name, (c) => ({
                                        ...c,
                                        [section.key]: [...(c[section.key] ?? []), clean],
                                      }));
                                      setNpcMemDraft((d) => ({ ...d, [section.key]: "" }));
                                    }}
                                    style={{
                                      width: 36,
                                      height: 36,
                                      borderRadius: 18,
                                      backgroundColor: npcMemDraft[section.key].trim() ? colors.accent : colors.obsidian700,
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <Ionicons name="add" size={18} color={colors.white} />
                                  </Pressable>
                                </View>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </Card>
                    );
                  })
                )}
              </View>
            </>
          ) : null}

          {tab === "style" ? (
            <>
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4, paddingHorizontal: 4 }}>
                  Writing style
                </Text>
                <Card style={{ gap: 12 }}>
                  <SegmentedControl
                    value={
                      effectiveStyle === "CUSTOM" && !limits.allowCustomSystemPrompt
                        ? "GROUNDED_MODERN"
                        : effectiveStyle
                    }
                    options={[
                      { value: "GROUNDED_MODERN", label: "Grounded" },
                      { value: "CINEMATIC", label: "Cinematic" },
                      { value: "CUSTOM", label: "Custom" },
                    ]}
                    onChange={(v) => handleSelectStyle(v as WritingStyle)}
                  />
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 10 }}>
                    <Text style={{ color: colors.alabaster200, fontSize: 13 }}>Apply to this chat only</Text>
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityLabel="Apply style to this chat only"
                      accessibilityState={{ checked: isChatStyleOverride }}
                      onPress={() => {
                        if (isChatStyleOverride) {
                          void updateOverride({ styleOverride: "INHERIT" });
                          void app.updateSettings({ writingStyle: effectiveStyle }).catch(() => {});
                        } else {
                          void updateOverride({ styleOverride: effectiveStyle });
                        }
                      }}
                      style={{ width: 42, height: 25, borderRadius: 13, backgroundColor: isChatStyleOverride ? colors.success : colors.obsidian600, justifyContent: "center", paddingHorizontal: 2 }}
                    >
                      <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: colors.white, alignSelf: isChatStyleOverride ? "flex-end" : "flex-start" }} />
                    </Pressable>
                  </View>
                  {effectiveStyle !== "CUSTOM" ? (
                    <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 8, gap: 8 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="View system prompt"
                        hitSlop={6}
                        onPress={() => setShowPromptPreview((v) => !v)}
                        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
                      >
                        <Text style={{ color: colors.alabaster400, fontSize: 12 }}>View system prompt</Text>
                        <AccordionChevron open={showPromptPreview} />
                      </Pressable>
                      {showPromptPreview ? (
                        <View style={{ backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 10, padding: 10 }}>
                          <Text style={{ color: colors.alabaster300, fontSize: 11, lineHeight: 17 }}>{WRITING_STYLE_PROMPTS[effectiveStyle]}</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : !limits.allowCustomSystemPrompt ? (
                    <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 10, gap: 8 }}>
                      <Text style={{ color: colors.alabaster200, fontSize: 12 }}>Custom system prompts require Shinobi.</Text>
                      <Button title="View plans" kind="secondary" onPress={handleViewPlans} />
                    </View>
                  ) : (
                    <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 10, gap: 8 }}>
                      <Input
                        value={customPrompt}
                        onChangeText={setCustomPrompt}
                        placeholder="Enter custom system prompt instructions…"
                        multiline
                        accessibilityLabel="Custom system prompt"
                        style={{ minHeight: 88, textAlignVertical: "top" }}
                      />
                      <Button title={saving ? "Saving…" : "Save custom prompt"} kind="secondary" busy={saving} onPress={() => void saveCustomPrompt()} />
                    </View>
                  )}
                </Card>
              </View>

              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
                  <Text style={{ color: colors.alabaster400, fontSize: 11, fontFamily: typography.sansMedium, textTransform: "uppercase", letterSpacing: 0.4 }}>
                    Samplers
                  </Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Reset samplers" hitSlop={8} onPress={resetSamplers}>
                    <Text style={{ color: colors.accent, fontFamily: typography.sansMedium, fontSize: 12 }}>Reset</Text>
                  </Pressable>
                </View>
                <Card style={{ gap: 12 }}>
                  {limits.allowAdvancedSamplers ? (
                    <>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={{ color: colors.alabaster200, fontSize: 13 }}>Use chat sampler overrides</Text>
                        <Pressable
                          accessibilityRole="switch"
                          accessibilityLabel="Use chat sampler overrides"
                          accessibilityState={{ checked: chat.useSamplerOverride }}
                          onPress={() => void updateOverride({ useSamplerOverride: !chat.useSamplerOverride })}
                          style={{ width: 42, height: 25, borderRadius: 13, backgroundColor: chat.useSamplerOverride ? colors.success : colors.obsidian600, justifyContent: "center", paddingHorizontal: 2 }}
                        >
                          <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: colors.white, alignSelf: chat.useSamplerOverride ? "flex-end" : "flex-start" }} />
                        </Pressable>
                      </View>
                      <Slider label="Temperature" value={chat.useSamplerOverride ? chat.temperatureOverride : (app.activePreset?.temperature ?? DEFAULT_SAMPLERS.temperature)} minimumValue={0} maximumValue={2} step={0.01} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ temperatureOverride: n })} />
                      <Slider label="Top-p" value={chat.useSamplerOverride ? chat.topPOverride : (app.activePreset?.topP ?? DEFAULT_SAMPLERS.topP)} minimumValue={0} maximumValue={1} step={0.01} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ topPOverride: n })} />
                      <Slider label="Min-p" value={chat.useSamplerOverride ? chat.minPOverride : (app.activePreset?.minP ?? DEFAULT_SAMPLERS.minP)} minimumValue={0} maximumValue={1} step={0.01} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ minPOverride: n })} />
                      <Slider label="Repetition penalty" value={chat.useSamplerOverride ? chat.repetitionPenaltyOverride : (app.activePreset?.repetitionPenalty ?? DEFAULT_SAMPLERS.repetitionPenalty)} minimumValue={0.8} maximumValue={2} step={0.01} formatValue={(n) => n.toFixed(2)} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ repetitionPenaltyOverride: n })} />
                      <Slider label="Max tokens" value={chat.useSamplerOverride ? chat.maxTokensOverride : (app.activePreset?.maxTokens ?? DEFAULT_SAMPLERS.maxTokens)} minimumValue={64} maximumValue={4096} step={16} formatValue={(n) => String(Math.round(n))} disabled={!chat.useSamplerOverride} onSlidingComplete={(n) => void updateOverride({ maxTokensOverride: n })} />
                    </>
                  ) : (
                    <>
                      <Text style={{ color: colors.alabaster400, fontSize: 12, lineHeight: 18 }}>
                        Advanced samplers are locked on {app.tierSnapshot.label}. Upgrade to Shinobi for full control.
                      </Text>
                      <Button title={`Unlock samplers & ${limits.contextLimit.toLocaleString()} tok`} kind="secondary" onPress={handleViewPlans} />
                    </>
                  )}
                </Card>
              </View>

              <Text style={{ color: colors.alabaster400, fontSize: 11.5, textAlign: "center" }}>
                Effective style: {WRITING_STYLE_LABELS[effectiveStyle]}
              </Text>
            </>
          ) : null}
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </Sheet>
  );
}


/** Animated chevron used by the accordion headers (replaces the static up/down icon swap). */
function AccordionChevron({ open }: { open: boolean }) {
  const rotation = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    rotation.value = withTiming(open ? 1 : 0, {
      duration: motion.timingFast,
      easing: Easing.out(Easing.quad),
    });
  }, [open, rotation]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value * 180}deg` }],
  }));
  return (
    <Animated.View style={style}>
      <Ionicons name="chevron-down" size={15} color={colors.alabaster400} />
    </Animated.View>
  );
}

const st = StyleSheet.create({ kav: { justifyContent: "flex-end" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian700,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  chipText: {
    flexShrink: 1,
    color: colors.alabaster200,
    fontFamily: typography.sans,
    fontSize: 12,
    lineHeight: 16,
  },
  chipX: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
});
