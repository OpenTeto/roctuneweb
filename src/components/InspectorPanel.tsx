"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import {
  DEFAULT_FREE_SNAPSHOT,
  UserTierSnapshot,
} from "@/lib/tiers/config";
import {
  ApiPreset,
  ChatMemory,
  ChatMessage,
  ChatSession,
  UserPersona,
  UserSettings,
} from "@/lib/appwrite/schema";
import {
  ContextBreakdown,
  DEFAULT_SAMPLERS,
  LiveMindState,
  NpcProfile,
  parseLiveMindState,
  ReplyLengthMode,
  SamplerSettings,
  StyleOverride,
  WRITING_STYLE_PROMPTS,
  WritingStyle,
} from "@/lib/llm/config";
import {
  getSpeakerColorTheme,
  getSpeakerInitials,
} from "@/lib/chat/speakerColors";
import {
  getSideCharacterAvatar,
  normalizeSideCharacterAvatarKey,
  resizeNpcAvatarToBase64,
  SideCharacterAvatarMap,
} from "@/lib/chat/npcAvatars";
import { IosSegmentedControl } from "@/components/IosSegmentedControl";

interface InspectorPanelProps {
  chat: ChatSession;
  messages: ChatMessage[];
  pinnedMemories: ChatMemory[];
  autoMemory: boolean;
  autoSummary: boolean;
  scanningMemory: boolean;
  autoSummarizing: boolean;
  characterName: string;
  persona: UserPersona | null;
  settings: UserSettings | null;
  activePreset: ApiPreset | null;
  effectiveSamplers: SamplerSettings;
  replyLength: ReplyLengthMode;
  onChangeReplyLength: (mode: ReplyLengthMode) => void;
  contextBreakdown: ContextBreakdown;
  onToggleAutoMemory: (enabled: boolean) => void;
  onToggleAutoSummary: (enabled: boolean) => void;
  onAddPinnedMemory: (text: string) => Promise<void>;
  onDeletePinnedMemory: (id: string) => Promise<void>;
  onScanMemoriesNow: () => Promise<void>;
  onUpdateLiveState: (next: LiveMindState) => Promise<void>;
  onUpdateChatMemory: (patch: {
    memorySummary?: string;
    summaryUpToOrder?: number;
    authorsNote?: string;
    sideCharacterAvatars?: SideCharacterAvatarMap;
  }) => Promise<void>;
  onUpdateChatOverrides: (
    patch: Partial<{
      styleOverride: StyleOverride;
      useSamplerOverride: boolean;
      temperatureOverride: number;
      topPOverride: number;
      minPOverride: number;
      repetitionPenaltyOverride: number;
      maxTokensOverride: number;
    }>
  ) => Promise<void>;
  onUpdateGlobalSettings: (
    patch: Partial<Pick<UserSettings, "writingStyle" | "customSystemPrompt">>
  ) => Promise<void>;
  onUpdatePresetSamplers: (patch: Partial<SamplerSettings>) => Promise<void>;
  onCloseMobile?: () => void;
  tierSnapshot: UserTierSnapshot | null;
  tierLoading: boolean;
  onOpenUpgradeModal: () => void;
}

export function InspectorPanel({
  chat,
  messages,
  pinnedMemories,
  autoMemory,
  autoSummary,
  scanningMemory,
  autoSummarizing,
  characterName,
  persona,
  settings,
  effectiveSamplers,
  replyLength,
  onChangeReplyLength,
  contextBreakdown,
  onToggleAutoMemory,
  onToggleAutoSummary,
  onAddPinnedMemory,
  onDeletePinnedMemory,
  onScanMemoriesNow,
  onUpdateLiveState,
  onUpdateChatMemory,
  onUpdateChatOverrides,
  onUpdateGlobalSettings,
  onUpdatePresetSamplers,
  onCloseMobile,
  tierSnapshot,
  tierLoading,
  onOpenUpgradeModal,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<"memory" | "characters" | "style">("memory");

  const [newMemoryText, setNewMemoryText] = useState("");
  const [addingMemory, setAddingMemory] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState(chat.memorySummary);
  const [noteDraft, setNoteDraft] = useState(chat.authorsNote);
  const [customPromptDraft, setCustomPromptDraft] = useState(
    settings?.customSystemPrompt ?? ""
  );

  const [savingMemory, setSavingMemory] = useState(false);
  const [savedMemoryFlag, setSavedMemoryFlag] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [savingPrompt, setSavingPrompt] = useState(false);

  const [showAuthorsNote, setShowAuthorsNote] = useState(
    Boolean(chat.authorsNote.trim())
  );
  const [showSystemPromptPreview, setShowSystemPromptPreview] = useState(false);
  const [newUnknownText, setNewUnknownText] = useState("");
  const [addingUnknown, setAddingUnknown] = useState(false);
  const [newCharKnowsText, setNewCharKnowsText] = useState("");
  const [addingCharKnows, setAddingCharKnows] = useState(false);

  const [showAddNpc, setShowAddNpc] = useState(false);
  const [editingNpcName, setEditingNpcName] = useState<string | null>(null);
  const [npcDraft, setNpcDraft] = useState<NpcProfile>({
    name: "",
    role: "",
    personality: "",
    appearance: "",
    relationship: "",
  });
  const [savingNpc, setSavingNpc] = useState(false);
  const [expandedNpcKey, setExpandedNpcKey] = useState<string | null>(null);
  const [npcMemDraft, setNpcMemDraft] = useState<{
    knows: string;
    unknown: string;
    pinned: string;
  }>({ knows: "", unknown: "", pinned: "" });

  const liveMind = parseLiveMindState(chat.liveState);

  const updateSingleNpc = async (
    targetName: string,
    updater: (npc: NpcProfile) => NpcProfile
  ) => {
    const targetKey = targetName.toLowerCase();
    const nextChars = liveMind.characters.map((c) =>
      c.name.toLowerCase() === targetKey ? updater(c) : c
    );
    await onUpdateLiveState({
      ...liveMind,
      characters: nextChars,
      updatedAt: Date.now(),
    });
  };

  const handleSaveNpcProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = npcDraft.name.trim();
    if (!cleanName || savingNpc) return;
    setSavingNpc(true);
    try {
      const matchKey = (editingNpcName ?? cleanName).toLowerCase();
      const existing = liveMind.characters.find(
        (c) => c.name.toLowerCase() === matchKey
      );
      const cleanRel = (npcDraft.relationship ?? "").trim().slice(0, 120);
      const profile: NpcProfile = {
        name: cleanName.slice(0, 36),
        role: npcDraft.role.trim().slice(0, 60),
        personality: npcDraft.personality.trim().slice(0, 140),
        appearance: npcDraft.appearance.trim().slice(0, 100),
        ...(cleanRel ? { relationship: cleanRel } : {}),
        ...(existing?.knows && existing.knows.length > 0
          ? { knows: existing.knows }
          : {}),
        ...(existing?.unknown && existing.unknown.length > 0
          ? { unknown: existing.unknown }
          : {}),
        ...(existing?.pinned && existing.pinned.length > 0
          ? { pinned: existing.pinned }
          : {}),
      };
      const nextChars = existing
        ? liveMind.characters.map((c) =>
            c.name.toLowerCase() === matchKey ? profile : c
          )
        : [...liveMind.characters, profile].slice(0, 6);
      await onUpdateLiveState({
        ...liveMind,
        characters: nextChars,
        updatedAt: Date.now(),
      });
      setShowAddNpc(false);
      setEditingNpcName(null);
      setNpcDraft({
        name: "",
        role: "",
        personality: "",
        appearance: "",
        relationship: "",
      });
    } finally {
      setSavingNpc(false);
    }
  };

  useEffect(() => {
    setMemoryDraft(chat.memorySummary);
    setNoteDraft(chat.authorsNote);
    setShowAuthorsNote(Boolean(chat.authorsNote.trim()));
  }, [chat.id, chat.memorySummary, chat.authorsNote]);

  useEffect(() => {
    setCustomPromptDraft(settings?.customSystemPrompt ?? "");
  }, [settings?.customSystemPrompt]);

  const usagePct = Math.min(
    100,
    Math.round(
      (contextBreakdown.totalTokens /
        Math.max(1, contextBreakdown.contextLimit)) *
        100
    )
  );

  const isMemoryDirty =
    memoryDraft !== chat.memorySummary || noteDraft !== chat.authorsNote;

  const handleSaveMemoryAndNote = async () => {
    setSavingMemory(true);
    try {
      await onUpdateChatMemory({
        memorySummary: memoryDraft,
        authorsNote: noteDraft,
      });
      setSavedMemoryFlag(true);
      setTimeout(() => setSavedMemoryFlag(false), 1800);
    } finally {
      setSavingMemory(false);
    }
  };

  const handleSummarizeOlder = async () => {
    const KEEP_RECENT = 6;
    const cutoff = chat.summaryUpToOrder ?? -1;
    const activeMsgs = messages
      .filter((m) => m.orderIndex > cutoff)
      .map((m) => ({
        role: m.role,
        content: m.swipes[m.activeSwipeIndex] ?? "",
        orderIndex: m.orderIndex,
      }))
      .filter((m) => m.content.trim().length > 0);

    if (activeMsgs.length <= KEEP_RECENT) {
      setSummaryError(
        `Need more than ${KEEP_RECENT} messages in live context to compact`
      );
      return;
    }

    const toSummarize = activeMsgs.slice(0, -KEEP_RECENT);
    const newCutoffOrder = toSummarize[toSummarize.length - 1].orderIndex;

    setSummarizing(true);
    setSummaryError(null);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          existingSummary: memoryDraft,
          characterName,
          userName: persona?.name || "User",
          pinnedMemories: pinnedMemories.map((m) => m.text),
          liveState: liveMind,
          messages: toSummarize.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setMemoryDraft(data.summary);
      await onUpdateChatMemory({
        memorySummary: data.summary,
        summaryUpToOrder: newCutoffOrder,
      });
      setSavedMemoryFlag(true);
      setTimeout(() => setSavedMemoryFlag(false), 1800);
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : "Summarization failed"
      );
    } finally {
      setSummarizing(false);
    }
  };

  const handleSamplerChange = (key: keyof SamplerSettings, value: number) => {
    if (chat.useSamplerOverride) {
      const map: Record<string, Record<string, number>> = {
        temperature: { temperatureOverride: value },
        minP: { minPOverride: value },
        topP: { topPOverride: value },
        repetitionPenalty: { repetitionPenaltyOverride: value },
        maxTokens: { maxTokensOverride: Math.round(value) },
      };
      if (key === "contextLimit") {
        void onUpdatePresetSamplers({ contextLimit: Math.round(value) });
      } else if (map[key]) {
        void onUpdateChatOverrides(map[key]);
      }
    } else {
      void onUpdatePresetSamplers({ [key]: value });
    }
  };

  const handleResetSamplers = () => {
    if (chat.useSamplerOverride) {
      void onUpdateChatOverrides({
        temperatureOverride: DEFAULT_SAMPLERS.temperature,
        minPOverride: DEFAULT_SAMPLERS.minP,
        topPOverride: DEFAULT_SAMPLERS.topP,
        repetitionPenaltyOverride: DEFAULT_SAMPLERS.repetitionPenalty,
        maxTokensOverride: DEFAULT_SAMPLERS.maxTokens,
      });
    } else {
      void onUpdatePresetSamplers(DEFAULT_SAMPLERS);
    }
  };

  const effectiveStyle: WritingStyle =
    chat.styleOverride === "INHERIT"
      ? settings?.writingStyle ?? "GROUNDED_MODERN"
      : chat.styleOverride;

  const isChatStyleOverride = chat.styleOverride !== "INHERIT";

  const resolvedTier = tierSnapshot ?? DEFAULT_FREE_SNAPSHOT;
  const tierLimits = resolvedTier.limits;
  const isInspectorLoading = tierLoading && !tierSnapshot;
  const isInspectorLocked = !tierSnapshot || !tierLimits.allowInspector;
  const maxPinned = tierLimits.maxPinnedMemories;
  const atPinnedLimit =
    maxPinned !== null && pinnedMemories.length >= maxPinned;

  const handleSelectStyle = (style: WritingStyle) => {
    if (style === "CUSTOM" && !tierLimits.allowCustomSystemPrompt) {
      onOpenUpgradeModal();
      return;
    }
    if (isChatStyleOverride) {
      void onUpdateChatOverrides({ styleOverride: style });
    } else {
      void onUpdateGlobalSettings({ writingStyle: style });
    }
  };

  if (isInspectorLoading) {
    return (
      <aside
        aria-busy="true"
        aria-label="Loading inspector"
        className="h-full flex flex-col ios-glass-panel w-full lg:w-[340px] shrink-0 lg:rounded-[22px] lg:border lg:border-white/[0.09] overflow-hidden"
      >
        <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-white">
            Inspector
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="ios-press lg:hidden w-11 h-11 -mr-2.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08] flex items-center justify-center"
              aria-label="Close inspector"
            >
              <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mx-4 mt-1 rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] p-4 space-y-3 animate-pulse shrink-0">
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded-full bg-[#2C2C2E]" />
            <div className="h-3 w-12 rounded-full bg-[#2C2C2E]" />
          </div>
          <div className="h-7 w-28 rounded-lg bg-[#2C2C2E]" />
          <div className="h-[3px] w-full rounded-full bg-[#2C2C2E]" />
          <div className="flex items-center justify-between">
            <div className="h-2.5 w-14 rounded-full bg-[#2C2C2E]" />
            <div className="h-2.5 w-20 rounded-full bg-[#2C2C2E]" />
          </div>
        </div>

        <div className="px-4 pt-6 space-y-4 flex-1 animate-pulse">
          <div className="space-y-2">
            <div className="h-3 w-24 rounded-full bg-[#1C1C1E]" />
            <div className="h-5 w-44 rounded-lg bg-[#1C1C1E]" />
            <div className="h-3.5 w-full rounded-full bg-[#1C1C1E]" />
          </div>
          <div className="rounded-[14px] bg-[#1C1C1E] border border-white/[0.06] divide-y divide-white/[0.06]">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="px-3.5 py-3 flex items-center justify-between">
                <div className="h-3.5 w-36 rounded-full bg-[#2C2C2E]" />
                <div className="h-3 w-12 rounded-full bg-[#2C2C2E]" />
              </div>
            ))}
          </div>
        </div>
      </aside>
    );
  }

  if (isInspectorLocked) {
    const dailyLimit = resolvedTier.dailyLimit ?? 35;
    const usedCount = resolvedTier.dailyMsgCount;
    const remainingCount = resolvedTier.remaining ?? dailyLimit;
    const remainingPct =
      dailyLimit > 0
        ? Math.max(0, Math.min(100, (remainingCount / dailyLimit) * 100))
        : 0;
    const isEmpty = remainingCount === 0;
    const isLow = !isEmpty && remainingPct <= 20;
    const barColor = isEmpty
      ? "bg-[#FF453A]"
      : isLow
      ? "bg-[#FF9F0A]"
      : "bg-[#F5F5F7]";
    const countColor = isEmpty
      ? "text-[#FF453A]"
      : isLow
      ? "text-[#FF9F0A]"
      : "text-white";

    return (
      <aside className="h-full flex flex-col ios-glass-panel w-full lg:w-[340px] shrink-0 lg:rounded-[22px] lg:border lg:border-white/[0.09] overflow-hidden">
        <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-white">
            Inspector
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="ios-press lg:hidden w-11 h-11 -mr-2.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08] flex items-center justify-center"
              aria-label="Close inspector"
            >
              <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Daily Messages Card */}
        <div
          style={{ animationDelay: "40ms" }}
          className="ios-card-rise mx-4 mt-1 rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] p-4 space-y-3 shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-[#8E8E93]">Daily messages</span>
            <span className="text-[12px] font-medium text-[#AEAEB2]">
              {resolvedTier.label}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span
              key={`${resolvedTier.tier}-${remainingCount}`}
              className={`ios-quota-tick text-[28px] font-semibold tracking-[-0.03em] leading-none tabular-nums ${countColor}`}
            >
              {remainingCount}
            </span>
            <span className="text-[13px] text-[#8E8E93] tabular-nums">
              of {dailyLimit} left today
            </span>
          </div>

          <div className="h-[3px] rounded-full bg-[#2C2C2E] overflow-hidden">
            <div
              style={{ width: `${remainingPct}%`, animationDelay: "140ms" }}
              className={`ios-bar-grow h-full rounded-full transition-[width,background-color] duration-300 ${barColor}`}
            />
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-[#8E8E93] tabular-nums">
            <span>{usedCount} used</span>
            <span>Resets 00:00 UTC</span>
          </div>
        </div>

        {/* Minimalist Upgrade Section */}
        <div className="px-4 pt-6 pb-5 flex-1 overflow-y-auto flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div style={{ animationDelay: "85ms" }} className="ios-view-in">
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[#8E8E93]">
                <Lock className="w-[13px] h-[13px]" strokeWidth={1.5} aria-hidden="true" />
                <span>Inspector locked</span>
              </span>
              <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-white mt-1.5">
                Unlock story memory
              </h3>
              <p className="text-[13px] text-[#8E8E93] leading-relaxed mt-1">
                Pin lasting facts, keep long-term summaries, and customize writing controls.
              </p>
            </div>

            <div className="rounded-[14px] bg-[#1C1C1E] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden">
              {[
                { label: "Longer replies", meta: "Upgrade" },
                { label: "Pinned facts & secrets", meta: "Upgrade" },
                { label: "Long-term summaries", meta: "Upgrade" },
                { label: "Longer story memory", meta: "Upgrade" },
                { label: "Custom prompt & controls", meta: "Upgrade" },
              ].map((row, idx) => (
                <div
                  key={row.label}
                  style={{ animationDelay: `${125 + idx * 45}ms` }}
                  className="ios-list-item ios-row-press px-3.5 py-3 flex items-center justify-between gap-3 text-[13px] hover:bg-white/[0.03]"
                >
                  <span className="text-[#EBEBF5]">{row.label}</span>
                  <span className="text-[12px] text-[#8E8E93] tabular-nums shrink-0">
                    {row.meta}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{ animationDelay: "260ms" }}
            className="ios-footer-settle space-y-2.5"
          >
            <button
              type="button"
              onClick={onOpenUpgradeModal}
              className="ios-press w-full h-11 rounded-[12px] bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[14px] font-semibold flex items-center justify-center"
            >
              View plans
            </button>
            <p className="text-[11.5px] text-[#8E8E93] text-center tabular-nums">
              Free includes 35 short messages/day and standard memory
            </p>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="h-full flex flex-col ios-glass-panel w-full lg:w-[340px] shrink-0 lg:rounded-[22px] lg:border lg:border-white/[0.09] overflow-hidden">
      {/* iOS 3-Way Segmented Control Header */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center gap-2.5 shrink-0">
        <IosSegmentedControl
          ariaLabel="Inspector sections"
          value={tab}
          onChange={setTab}
          size="sm"
          options={[
            { value: "memory", label: "Memory" },
            { value: "characters", label: "Side chars" },
            { value: "style", label: "Style" },
          ]}
          className="flex-1"
        />

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="ios-press lg:hidden p-1.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08]"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Inset Context Strip */}
      <div className="mx-3.5 mb-2 px-3 py-2 rounded-[12px] bg-[#1C1C1E] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-[#8E8E93] flex items-center gap-1.5">
            <span>Context</span>
            {contextBreakdown.droppedCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#0A84FF]/15 text-[#0A84FF] text-[10px] font-medium">
                {contextBreakdown.droppedCount} trimmed
              </span>
            )}
          </span>
          <span className="font-mono tabular-nums text-[#EBEBF5] font-medium">
            {contextBreakdown.totalTokens.toLocaleString()} /{" "}
            {contextBreakdown.contextLimit.toLocaleString()} tok · {usagePct}%
          </span>
        </div>

        <div className="h-[3px] rounded-full bg-[#2C2C2E] overflow-hidden flex ios-bar-grow">
          <div
            style={{
              width: `${Math.min(
                100,
                (contextBreakdown.systemTokens /
                  contextBreakdown.contextLimit) *
                  100
              )}%`,
            }}
            className="bg-[#0A84FF] h-full transition-all duration-300"
            title={`Card & System: ~${contextBreakdown.systemTokens} tok`}
          />
          <div
            style={{
              width: `${Math.min(
                100,
                (contextBreakdown.memoryTokens /
                  contextBreakdown.contextLimit) *
                  100
              )}%`,
            }}
            className="bg-[#A1A1AA] h-full transition-all duration-300"
            title={`Memory: ~${contextBreakdown.memoryTokens} tok`}
          />
          <div
            style={{
              width: `${Math.min(
                100,
                (contextBreakdown.historyTokens /
                  contextBreakdown.contextLimit) *
                  100
              )}%`,
            }}
            className="bg-[#30D158] h-full transition-all duration-300"
            title={`Chat History: ~${contextBreakdown.historyTokens} tok`}
          />
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3.5 pt-1.5 pb-4">
        <div key={tab} className="space-y-5 ios-view-in">
          {tab === "memory" && (
            <>
              {/* Pinned Memories */}
              <section className="space-y-1.5">
                <div className="px-2 flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center gap-1.5">
                    <Pin className="w-3 h-3 text-[#0A84FF]" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      Shared pinned ({pinnedMemories.length}
                      {maxPinned !== null ? ` / ${maxPinned}` : ""})
                    </span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => void onScanMemoriesNow()}
                    disabled={scanningMemory || messages.length === 0}
                    className="ios-press text-[12px] font-medium text-[#0A84FF] hover:text-[#409CFF] inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    {scanningMemory && (
                      <Loader2
                        className="w-3 h-3 animate-spin"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )}
                    <span>{scanningMemory ? "Syncing…" : "Sync"}</span>
                  </button>
                </div>

                <div className="rounded-[14px] bg-[#1C1C1E] overflow-hidden">
                  {pinnedMemories.length === 0 ? (
                    <p className="px-3.5 py-3 text-[12.5px] text-[#8E8E93] leading-relaxed">
                      No pinned facts yet. Add permanent notes below or let Auto sync extract them.
                    </p>
                  ) : (
                    <ul className="max-h-48 overflow-y-auto divide-y divide-[#38383A]/50">
                      {pinnedMemories.map((mem) => (
                        <li
                          key={mem.id}
                          className="ios-list-item group px-3.5 py-2.5 flex items-start gap-2.5 text-[12.5px]"
                        >
                          <span
                            className={`font-mono text-[10px] uppercase shrink-0 mt-0.5 ${
                              mem.source === "AI"
                                ? "text-[#0A84FF]"
                                : "text-[#8E8E93]"
                            }`}
                          >
                            {mem.source === "AI" ? "AI" : "You"}
                          </span>
                          <span className="flex-1 min-w-0 text-[#EBEBF5] leading-snug break-words">
                            {mem.text}
                          </span>
                          <button
                            type="button"
                            onClick={() => void onDeletePinnedMemory(mem.id)}
                            className="ios-press opacity-70 sm:opacity-0 sm:group-hover:opacity-100 text-[#8E8E93] hover:text-[#FF453A] p-0.5 shrink-0 transition-opacity"
                            title="Delete memory"
                            aria-label={`Delete memory: ${mem.text}`}
                          >
                            <Trash2
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {atPinnedLimit ? (
                    <button
                      type="button"
                      onClick={onOpenUpgradeModal}
                      className="ios-row-press border-t border-[#38383A]/50 w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04]"
                    >
                      <span className="text-[12px] text-[#A1A1AA]">
                        {maxPinned}/{maxPinned} limit reached · Shinobi unlocks unlimited
                      </span>
                      <Lock
                        className="w-3.5 h-3.5 text-[#8E8E93] shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const clean = newMemoryText.trim();
                        if (!clean || addingMemory) return;
                        setAddingMemory(true);
                        try {
                          await onAddPinnedMemory(clean);
                          setNewMemoryText("");
                        } finally {
                          setAddingMemory(false);
                        }
                      }}
                      className="border-t border-[#38383A]/50 px-3 py-2 flex items-center gap-2"
                    >
                      <input
                        id="new-pinned-memory"
                        type="text"
                        maxLength={240}
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        aria-label="Add permanent memory fact"
                        placeholder="Add permanent fact…"
                        className="flex-1 min-w-0 bg-transparent text-[13px] text-white placeholder:text-[#636366] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={addingMemory || !newMemoryText.trim()}
                        aria-label="Add pinned memory"
                        className="ios-press w-7 h-7 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white flex items-center justify-center shrink-0 disabled:bg-[#2C2C2E] disabled:text-[#636366]"
                      >
                        {addingMemory ? (
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        ) : (
                          <Plus
                            className="w-3.5 h-3.5"
                            strokeWidth={2.25}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </form>
                  )}
                </div>
              </section>

              {/* Private Knowledge of Main Character */}
              <section className="space-y-1.5">
                <h3 className="px-2 text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center gap-1.5">
                  <Eye
                    className="w-3 h-3 text-[#30D158]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {characterName} knows privately ({liveMind.charKnows.length})
                  </span>
                </h3>
                <div className="rounded-[14px] bg-[#1C1C1E] overflow-hidden">
                  {liveMind.charKnows.length === 0 ? (
                    <p className="px-3.5 py-3 text-[12.5px] text-[#636366] italic">
                      No private facts tracked for {characterName} yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#38383A]/50">
                      {liveMind.charKnows.map((item) => (
                        <li
                          key={item}
                          className="ios-list-item px-3.5 py-2.5 flex items-start gap-2 text-[12.5px]"
                        >
                          <span className="flex-1 min-w-0 text-[#EBEBF5] leading-snug break-words">
                            {item}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdateLiveState({
                                ...liveMind,
                                charKnows: liveMind.charKnows.filter(
                                  (k) => k !== item
                                ),
                                updatedAt: Date.now(),
                              })
                            }
                            className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-0.5 shrink-0"
                            title="Remove private knowledge"
                            aria-label={`Remove private knowledge: ${item}`}
                          >
                            <X
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const clean = newCharKnowsText.trim();
                      if (!clean || addingCharKnows) return;
                      setAddingCharKnows(true);
                      try {
                        await onUpdateLiveState({
                          ...liveMind,
                          charKnows: [...liveMind.charKnows, clean],
                          updatedAt: Date.now(),
                        });
                        setNewCharKnowsText("");
                      } finally {
                        setAddingCharKnows(false);
                      }
                    }}
                    className="border-t border-[#38383A]/50 px-3 py-2 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      maxLength={220}
                      value={newCharKnowsText}
                      onChange={(e) => setNewCharKnowsText(e.target.value)}
                      aria-label={`Add private fact only ${characterName} knows`}
                      placeholder={`Only ${characterName} knows…`}
                      className="flex-1 min-w-0 bg-transparent text-[13px] text-white placeholder:text-[#636366] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={addingCharKnows || !newCharKnowsText.trim()}
                      aria-label="Add private knowledge"
                      className="ios-press w-7 h-7 rounded-full bg-[#30D158]/20 hover:bg-[#30D158]/30 text-[#30D158] flex items-center justify-center shrink-0 disabled:bg-[#2C2C2E] disabled:text-[#636366]"
                    >
                      <Plus
                        className="w-3.5 h-3.5"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                    </button>
                  </form>
                </div>
              </section>

              {/* Unknown to Character */}
              <section className="space-y-1.5">
                <h3 className="px-2 text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center gap-1.5">
                  <EyeOff
                    className="w-3 h-3 text-[#FF9F0A]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    Unknown to {characterName} ({liveMind.unknownToChar.length})
                  </span>
                </h3>
                <div className="rounded-[14px] bg-[#1C1C1E] overflow-hidden">
                  {liveMind.unknownToChar.length === 0 ? (
                    <p className="px-3.5 py-3 text-[12.5px] text-[#636366] italic">
                      No hidden secrets tracked yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#38383A]/50">
                      {liveMind.unknownToChar.map((item) => (
                        <li
                          key={item}
                          className="ios-list-item px-3.5 py-2.5 flex items-start gap-2 text-[12.5px]"
                        >
                          <span className="flex-1 min-w-0 text-[#EBEBF5] leading-snug break-words">
                            {item}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdateLiveState({
                                ...liveMind,
                                unknownToChar: liveMind.unknownToChar.filter(
                                  (u) => u !== item
                                ),
                              })
                            }
                            className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-0.5 shrink-0"
                            title="Remove unknown"
                            aria-label={`Remove unknown: ${item}`}
                          >
                            <X
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const clean = newUnknownText.trim();
                      if (!clean || addingUnknown) return;
                      setAddingUnknown(true);
                      try {
                        await onUpdateLiveState({
                          ...liveMind,
                          unknownToChar: [...liveMind.unknownToChar, clean],
                          updatedAt: Date.now(),
                        });
                        setNewUnknownText("");
                      } finally {
                        setAddingUnknown(false);
                      }
                    }}
                    className="border-t border-[#38383A]/50 px-3 py-2 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      maxLength={180}
                      value={newUnknownText}
                      onChange={(e) => setNewUnknownText(e.target.value)}
                      aria-label={`Add something ${characterName} does not know`}
                      placeholder={`Add secret ${characterName} doesn't know…`}
                      className="flex-1 min-w-0 bg-transparent text-[13px] text-white placeholder:text-[#636366] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={addingUnknown || !newUnknownText.trim()}
                      aria-label="Add secret"
                      className="ios-press w-7 h-7 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white flex items-center justify-center shrink-0 disabled:bg-[#2C2C2E] disabled:text-[#636366]"
                    >
                      <Plus
                        className="w-3.5 h-3.5"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                    </button>
                  </form>
                </div>
              </section>

              {/* Long-Term Summary */}
              <section className="space-y-1.5">
                <div className="px-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="inspector-long-term-summary"
                    className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]"
                  >
                    Long-term summary
                  </label>
                  <button
                    type="button"
                    onClick={handleSummarizeOlder}
                    disabled={summarizing || autoSummarizing || messages.length < 2}
                    className="ios-press text-[12px] font-medium text-[#0A84FF] hover:text-[#409CFF] inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    {(summarizing || autoSummarizing) && (
                      <Loader2
                        className="w-3 h-3 animate-spin"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {summarizing || autoSummarizing ? "Summarizing…" : "Summarize"}
                    </span>
                  </button>
                </div>

                <div className="rounded-[14px] bg-[#1C1C1E] p-3 space-y-2">
                  {summaryError && (
                    <p className="ios-toast-in text-[12px] text-[#FF453A]">
                      {summaryError}
                    </p>
                  )}
                  <textarea
                    id="inspector-long-term-summary"
                    rows={4}
                    maxLength={12000}
                    value={memoryDraft}
                    onChange={(e) => setMemoryDraft(e.target.value)}
                    placeholder="Key plot events, locations, and relationship state…"
                    className="w-full bg-transparent text-[13px] text-[#EBEBF5] placeholder:text-[#636366] leading-relaxed resize-y focus:outline-none"
                  />
                  {(chat.summaryUpToOrder ?? -1) >= 0 && (
                    <p className="text-[11px] text-[#8E8E93] pt-1 border-t border-white/[0.06]">
                      Older messages compacted into summary; recent messages stay in live context. Clear summary to restore all.
                    </p>
                  )}
                </div>
              </section>

              {/* Collapsible Author's Note */}
              <section className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setShowAuthorsNote((v) => !v)}
                  aria-expanded={showAuthorsNote}
                  className="ios-row-press w-full px-2 py-0.5 flex items-center justify-between text-left"
                >
                  <span className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center gap-2">
                    <span>Author&apos;s note</span>
                    {noteDraft.trim() && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0A84FF]" />
                    )}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#8E8E93] transition-transform duration-200 ${
                      showAuthorsNote ? "rotate-180" : ""
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>

                {showAuthorsNote && (
                  <div className="ios-collapse-in rounded-[14px] bg-[#1C1C1E] p-3">
                    <textarea
                      id="inspector-authors-note"
                      rows={3}
                      maxLength={2000}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Scene direction injected near the end of context…"
                      className="w-full bg-transparent text-[13px] text-[#EBEBF5] placeholder:text-[#636366] leading-relaxed focus:outline-none"
                    />
                  </div>
                )}
              </section>

              {/* iOS Settings-Style Automation Switches */}
              <section className="space-y-1.5">
                <h3 className="px-2 text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]">
                  Automation
                </h3>
                <div className="rounded-[14px] bg-[#1C1C1E] divide-y divide-[#38383A]/50">
                  <label
                    htmlFor="auto-memory-toggle"
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] text-white">
                        Auto-sync memory &amp; mind
                      </div>
                      <div className="text-[11px] text-[#8E8E93]">
                        Updates every 2 turns
                      </div>
                    </div>
                    <span className="relative inline-flex items-center shrink-0">
                      <input
                        id="auto-memory-toggle"
                        type="checkbox"
                        checked={autoMemory}
                        onChange={(e) => onToggleAutoMemory(e.target.checked)}
                        className="sr-only peer"
                      />
                      <span className="w-[42px] h-[25px] rounded-full bg-[#39393D] peer-checked:bg-[#30D158] transition-colors duration-200" />
                      <span className="absolute left-[2px] top-[2px] w-[21px] h-[21px] rounded-full bg-white shadow transition-transform duration-[260ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] peer-checked:translate-x-[17px]" />
                    </span>
                  </label>

                  <label
                    htmlFor="auto-summary-toggle"
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] text-white">
                        Auto-summarize at 90%
                      </div>
                      <div className="text-[11px] text-[#8E8E93]">
                        Compresses older history
                      </div>
                    </div>
                    <span className="relative inline-flex items-center shrink-0">
                      <input
                        id="auto-summary-toggle"
                        type="checkbox"
                        checked={autoSummary}
                        onChange={(e) => onToggleAutoSummary(e.target.checked)}
                        className="sr-only peer"
                      />
                      <span className="w-[42px] h-[25px] rounded-full bg-[#39393D] peer-checked:bg-[#30D158] transition-colors duration-200" />
                      <span className="absolute left-[2px] top-[2px] w-[21px] h-[21px] rounded-full bg-white shadow transition-transform duration-[260ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] peer-checked:translate-x-[17px]" />
                    </span>
                  </label>
                </div>
              </section>

              {(isMemoryDirty || savedMemoryFlag || savingMemory) && (
                <button
                  type="button"
                  onClick={handleSaveMemoryAndNote}
                  disabled={savingMemory}
                  className="ios-press ios-view-in w-full h-10 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {savingMemory ? (
                    <Loader2
                      className="w-4 h-4 animate-spin"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  ) : savedMemoryFlag ? (
                    <Check className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                  <span>
                    {savedMemoryFlag ? "Saved" : "Save summary & note"}
                  </span>
                </button>
              )}
            </>
          )}

          {tab === "characters" && (
            <>
              <div className="px-2 flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center gap-1.5">
                  <Users
                    className="w-3.5 h-3.5 text-[#8E8E93]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    Side characters ({liveMind.characters.length})
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (showAddNpc && !editingNpcName) {
                      setShowAddNpc(false);
                    } else {
                      setEditingNpcName(null);
                      setNpcDraft({
                        name: "",
                        role: "",
                        personality: "",
                        appearance: "",
                        relationship: "",
                      });
                      setShowAddNpc(true);
                    }
                  }}
                  className="ios-press text-[12px] font-semibold text-[#0A84FF] hover:text-[#409CFF] inline-flex items-center gap-1"
                >
                  <Plus
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      showAddNpc && !editingNpcName ? "rotate-45" : ""
                    }`}
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                  <span>{showAddNpc && !editingNpcName ? "Cancel" : "Add"}</span>
                </button>
              </div>

              {showAddNpc && (
                <form
                  onSubmit={handleSaveNpcProfile}
                  className="ios-collapse-in rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] p-3.5 space-y-2.5"
                >
                  <p className="text-[12px] font-semibold text-white">
                    {editingNpcName ? `Edit ${editingNpcName}` : "New side character"}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={36}
                      value={npcDraft.name}
                      onChange={(e) =>
                        setNpcDraft((d) => ({ ...d, name: e.target.value }))
                      }
                      placeholder="Name (e.g. Sakura)"
                      className="h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                    />
                    <input
                      type="text"
                      maxLength={60}
                      value={npcDraft.role}
                      onChange={(e) =>
                        setNpcDraft((d) => ({ ...d, role: e.target.value }))
                      }
                      placeholder="Role (e.g. roommate)"
                      className="h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={140}
                    value={npcDraft.personality}
                    onChange={(e) =>
                      setNpcDraft((d) => ({ ...d, personality: e.target.value }))
                    }
                    placeholder="Personality & voice…"
                    className="w-full h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                  />
                  <input
                    type="text"
                    maxLength={100}
                    value={npcDraft.appearance}
                    onChange={(e) =>
                      setNpcDraft((d) => ({ ...d, appearance: e.target.value }))
                    }
                    placeholder="Look / appearance (optional)…"
                    className="w-full h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={npcDraft.relationship ?? ""}
                    onChange={(e) =>
                      setNpcDraft((d) => ({ ...d, relationship: e.target.value }))
                    }
                    placeholder="Relationship / dynamic (optional)…"
                    className="w-full h-9 px-3 rounded-[10px] bg-[#2C2C2E] text-[13px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                  />
                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddNpc(false);
                        setEditingNpcName(null);
                      }}
                      className="ios-press h-8 px-3.5 rounded-full text-[12.5px] text-[#8E8E93] hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingNpc || !npcDraft.name.trim()}
                      className="ios-press h-8 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12.5px] font-semibold disabled:opacity-50"
                    >
                      {editingNpcName ? "Update" : "Save"}
                    </button>
                  </div>
                </form>
              )}

              {liveMind.characters.length === 0 && !showAddNpc ? (
                <div className="ios-card-rise rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] px-4 py-7 text-center space-y-2">
                  <div className="w-10 h-10 mx-auto rounded-full bg-[#2C2C2E] flex items-center justify-center text-[#8E8E93]">
                    <Users className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
                  </div>
                  <p className="text-[13.5px] font-semibold text-white">
                    No side characters yet
                  </p>
                  <p className="text-[12px] text-[#8E8E93] leading-relaxed max-w-[240px] mx-auto">
                    Profiles are created automatically when someone new enters the scene, or add one manually.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {liveMind.characters.map((npc, idx) => {
                    const theme = getSpeakerColorTheme(npc.name);
                    const npcKey = normalizeSideCharacterAvatarKey(npc.name);
                    const npcImg = getSideCharacterAvatar(
                      chat.sideCharacterAvatars,
                      npc.name
                    );
                    const isExpanded = expandedNpcKey === npcKey;
                    const knowsList = npc.knows ?? [];
                    const unknownList = npc.unknown ?? [];
                    const pinnedList = npc.pinned ?? [];
                    const memCount =
                      knowsList.length + unknownList.length + pinnedList.length;

                    return (
                      <section
                        key={npc.name}
                        style={{ animationDelay: `${idx * 45}ms` }}
                        className="ios-card-rise rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] overflow-hidden"
                      >
                        <div className="p-3.5 flex items-start gap-3">
                          <label
                            className="relative cursor-pointer shrink-0 group/av"
                            title={`Upload photo for ${npc.name}`}
                          >
                            {npcImg ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={npcImg}
                                alt={npc.name}
                                className="w-9 h-9 rounded-full object-cover ring-1 ring-white/[0.12] group-hover/av:opacity-80 transition-opacity"
                              />
                            ) : (
                              <div
                                style={{ background: theme.avatarGradient }}
                                className="w-9 h-9 rounded-full text-white text-[12px] font-semibold flex items-center justify-center select-none group-hover/av:opacity-80 transition-opacity shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                                aria-hidden="true"
                              >
                                {getSpeakerInitials(npc.name)}
                              </div>
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              aria-label={`Upload avatar for ${npc.name}`}
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file) return;
                                try {
                                  const dataUrl = await resizeNpcAvatarToBase64(file);
                                  const nextMap: SideCharacterAvatarMap = {
                                    ...(chat.sideCharacterAvatars ?? {}),
                                    [npcKey]: dataUrl,
                                  };
                                  await onUpdateChatMemory({
                                    sideCharacterAvatars: nextMap,
                                  });
                                } catch {
                                  // Ignore invalid image
                                }
                              }}
                            />
                          </label>

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p
                                  className="text-[14px] font-semibold leading-tight truncate"
                                  style={{ color: theme.nameHex }}
                                >
                                  {npc.name}
                                </p>
                                {npc.role && (
                                  <p className="text-[11.5px] text-[#8E8E93] truncate">
                                    {npc.role}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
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
                                  className="ios-press text-[#8E8E93] hover:text-white p-1.5 rounded-full hover:bg-white/[0.06]"
                                  title="Edit character"
                                  aria-label={`Edit ${npc.name}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onUpdateLiveState({
                                      ...liveMind,
                                      characters: liveMind.characters.filter(
                                        (c) => c.name !== npc.name
                                      ),
                                      updatedAt: Date.now(),
                                    })
                                  }
                                  className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-1.5 rounded-full hover:bg-white/[0.06]"
                                  title="Remove character"
                                  aria-label={`Remove ${npc.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {npc.personality && (
                              <p className="text-[12.5px] text-[#EBEBF5]/90 leading-snug break-words">
                                {npc.personality}
                              </p>
                            )}
                            {npc.appearance && (
                              <p className="text-[11.5px] text-[#8E8E93] leading-snug break-words">
                                Look: {npc.appearance}
                              </p>
                            )}
                            {npc.relationship && (
                              <p className="text-[11.5px] text-[#C7C7CC] leading-snug break-words">
                                Dynamic: {npc.relationship}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => {
                            if (isExpanded) {
                              setExpandedNpcKey(null);
                            } else {
                              setExpandedNpcKey(npcKey);
                              setNpcMemDraft({ knows: "", unknown: "", pinned: "" });
                            }
                          }}
                          className="ios-row-press w-full px-3.5 py-2.5 border-t border-white/[0.06] flex items-center justify-between text-left hover:bg-white/[0.03]"
                        >
                          <span className="text-[12px] font-medium text-[#EBEBF5] tabular-nums">
                            {memCount > 0
                              ? `Memory & secrets · ${memCount}`
                              : "Memory & secrets"}
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-[#8E8E93] transition-transform duration-200 ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>

                        {isExpanded && (
                          <div className="ios-collapse-in border-t border-white/[0.06] bg-[#161618] divide-y divide-white/[0.06]">
                            {/* Knows privately */}
                            <div className="p-3 space-y-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.04em] text-[#30D158]">
                                <Eye className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                <span>Knows privately ({knowsList.length})</span>
                              </div>
                              {knowsList.length > 0 && (
                                <ul className="space-y-1.5">
                                  {knowsList.map((item) => (
                                    <li
                                      key={item}
                                      className="ios-list-item flex items-start gap-2 text-[12px] text-[#EBEBF5] leading-snug"
                                    >
                                      <span className="flex-1 min-w-0 break-words">{item}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void updateSingleNpc(npc.name, (c) => ({
                                            ...c,
                                            knows: (c.knows ?? []).filter((x) => x !== item),
                                          }))
                                        }
                                        className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-0.5 shrink-0"
                                        aria-label={`Remove private knowledge: ${item}`}
                                      >
                                        <X className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const clean = npcMemDraft.knows.trim().slice(0, 160);
                                  if (!clean) return;
                                  await updateSingleNpc(npc.name, (c) => ({
                                    ...c,
                                    knows: [...(c.knows ?? []), clean],
                                  }));
                                  setNpcMemDraft((d) => ({ ...d, knows: "" }));
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  maxLength={160}
                                  value={npcMemDraft.knows}
                                  onChange={(e) =>
                                    setNpcMemDraft((d) => ({ ...d, knows: e.target.value }))
                                  }
                                  placeholder={`Only ${npc.name} knows…`}
                                  className="flex-1 min-w-0 h-8 px-2.5 rounded-[9px] bg-[#2C2C2E] text-[12px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#30D158]/60"
                                />
                                <button
                                  type="submit"
                                  disabled={!npcMemDraft.knows.trim()}
                                  className="ios-press w-7 h-7 rounded-full bg-[#30D158]/20 text-[#30D158] flex items-center justify-center shrink-0 disabled:opacity-40"
                                  aria-label={`Add private knowledge for ${npc.name}`}
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
                                </button>
                              </form>
                            </div>

                            {/* Unknown to this NPC */}
                            <div className="p-3 space-y-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.04em] text-[#FF9F0A]">
                                <EyeOff className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                <span>Unknown to {npc.name} ({unknownList.length})</span>
                              </div>
                              {unknownList.length > 0 && (
                                <ul className="space-y-1.5">
                                  {unknownList.map((item) => (
                                    <li
                                      key={item}
                                      className="ios-list-item flex items-start gap-2 text-[12px] text-[#EBEBF5] leading-snug"
                                    >
                                      <span className="flex-1 min-w-0 break-words">{item}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void updateSingleNpc(npc.name, (c) => ({
                                            ...c,
                                            unknown: (c.unknown ?? []).filter((x) => x !== item),
                                          }))
                                        }
                                        className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-0.5 shrink-0"
                                        aria-label={`Remove unknown for ${npc.name}: ${item}`}
                                      >
                                        <X className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const clean = npcMemDraft.unknown.trim().slice(0, 160);
                                  if (!clean) return;
                                  await updateSingleNpc(npc.name, (c) => ({
                                    ...c,
                                    unknown: [...(c.unknown ?? []), clean],
                                  }));
                                  setNpcMemDraft((d) => ({ ...d, unknown: "" }));
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  maxLength={160}
                                  value={npcMemDraft.unknown}
                                  onChange={(e) =>
                                    setNpcMemDraft((d) => ({ ...d, unknown: e.target.value }))
                                  }
                                  placeholder={`Hidden from ${npc.name}…`}
                                  className="flex-1 min-w-0 h-8 px-2.5 rounded-[9px] bg-[#2C2C2E] text-[12px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#FF9F0A]/60"
                                />
                                <button
                                  type="submit"
                                  disabled={!npcMemDraft.unknown.trim()}
                                  className="ios-press w-7 h-7 rounded-full bg-[#FF9F0A]/20 text-[#FF9F0A] flex items-center justify-center shrink-0 disabled:opacity-40"
                                  aria-label={`Add unknown for ${npc.name}`}
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
                                </button>
                              </form>
                            </div>

                            {/* Pinned for this NPC */}
                            <div className="p-3 space-y-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.04em] text-[#0A84FF]">
                                <Pin className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                <span>Pinned for {npc.name} ({pinnedList.length})</span>
                              </div>
                              {pinnedList.length > 0 && (
                                <ul className="space-y-1.5">
                                  {pinnedList.map((item) => (
                                    <li
                                      key={item}
                                      className="ios-list-item flex items-start gap-2 text-[12px] text-[#EBEBF5] leading-snug"
                                    >
                                      <span className="flex-1 min-w-0 break-words">{item}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void updateSingleNpc(npc.name, (c) => ({
                                            ...c,
                                            pinned: (c.pinned ?? []).filter((x) => x !== item),
                                          }))
                                        }
                                        className="ios-press text-[#8E8E93] hover:text-[#FF453A] p-0.5 shrink-0"
                                        aria-label={`Remove pinned fact for ${npc.name}: ${item}`}
                                      >
                                        <X className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const clean = npcMemDraft.pinned.trim().slice(0, 160);
                                  if (!clean) return;
                                  await updateSingleNpc(npc.name, (c) => ({
                                    ...c,
                                    pinned: [...(c.pinned ?? []), clean],
                                  }));
                                  setNpcMemDraft((d) => ({ ...d, pinned: "" }));
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  maxLength={160}
                                  value={npcMemDraft.pinned}
                                  onChange={(e) =>
                                    setNpcMemDraft((d) => ({ ...d, pinned: e.target.value }))
                                  }
                                  placeholder={`Lasting fact for ${npc.name}…`}
                                  className="flex-1 min-w-0 h-8 px-2.5 rounded-[9px] bg-[#2C2C2E] text-[12px] text-white placeholder:text-[#636366] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                                />
                                <button
                                  type="submit"
                                  disabled={!npcMemDraft.pinned.trim()}
                                  className="ios-press w-7 h-7 rounded-full bg-[#0A84FF]/20 text-[#0A84FF] flex items-center justify-center shrink-0 disabled:opacity-40"
                                  aria-label={`Add pinned fact for ${npc.name}`}
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
                                </button>
                              </form>
                            </div>
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === "style" && (
            <>
              {/* Reply Length */}
              <section className="space-y-1.5">
                <h3 className="px-2 text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center justify-between gap-2">
                  <span>Reply length</span>
                  {tierLimits.allowedReplyLengths.length === 1 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8E8E93] normal-case tracking-normal">
                      <Lock className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                      <span>Shinobi</span>
                    </span>
                  )}
                </h3>
                <div className="rounded-[14px] bg-[#1C1C1E] p-3 space-y-2">
                  <IosSegmentedControl
                    ariaLabel="Reply length"
                    size="sm"
                    value={replyLength}
                    onChange={(mode) => {
                      if (!tierLimits.allowedReplyLengths.includes(mode)) {
                        onOpenUpgradeModal();
                        return;
                      }
                      onChangeReplyLength(mode);
                    }}
                    options={[
                      { value: "short", label: "Short" },
                      { value: "medium", label: "Medium" },
                      { value: "full", label: "Full" },
                    ]}
                  />
                  <p className="text-[11px] text-[#8E8E93] leading-relaxed px-0.5">
                    {tierLimits.allowedReplyLengths.length === 1
                      ? "Locked to Medium on Kohai. Upgrade to Shinobi for Short, Medium, and Full replies."
                      : "Short: 1–3 sentences · Medium: 2–4 · Full: 5–8. Stops cleanly on sentence boundaries."}
                  </p>
                </div>
              </section>

              {/* Writing Style */}
              <section className="space-y-1.5">
                <h3 className="px-2 text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93]">
                  Writing style
                </h3>
                <div className="rounded-[14px] bg-[#1C1C1E] p-3 space-y-3">
                  <IosSegmentedControl
                    ariaLabel="Writing style"
                    size="sm"
                    value={
                      effectiveStyle === "CUSTOM" &&
                      !tierLimits.allowCustomSystemPrompt
                        ? "GROUNDED_MODERN"
                        : effectiveStyle
                    }
                    onChange={handleSelectStyle}
                    options={[
                      { value: "GROUNDED_MODERN", label: "Grounded" },
                      { value: "CINEMATIC", label: "Cinematic" },
                      { value: "CUSTOM", label: "Custom" },
                    ]}
                  />

                  <label
                    htmlFor="style-override-toggle"
                    className="flex items-center justify-between pt-2 border-t border-[#38383A]/50 cursor-pointer select-none"
                  >
                    <span className="text-[13px] text-[#EBEBF5]">
                      Apply to this chat only
                    </span>
                    <span className="relative inline-flex items-center">
                      <input
                        id="style-override-toggle"
                        type="checkbox"
                        checked={isChatStyleOverride}
                        onChange={(e) =>
                          void onUpdateChatOverrides({
                            styleOverride: e.target.checked
                              ? effectiveStyle
                              : "INHERIT",
                          })
                        }
                        className="sr-only peer"
                      />
                      <span className="w-[42px] h-[25px] rounded-full bg-[#39393D] peer-checked:bg-[#30D158] transition-colors duration-200" />
                      <span className="absolute left-[2px] top-[2px] w-[21px] h-[21px] rounded-full bg-white shadow transition-transform duration-[260ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] peer-checked:translate-x-[17px]" />
                    </span>
                  </label>

                  {effectiveStyle !== "CUSTOM" ? (
                    <div className="pt-1 border-t border-[#38383A]/50">
                      <button
                        type="button"
                        onClick={() => setShowSystemPromptPreview((v) => !v)}
                        className="ios-row-press w-full py-1 flex items-center justify-between text-[12px] text-[#8E8E93] hover:text-white"
                      >
                        <span>View system prompt</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${
                            showSystemPromptPreview ? "rotate-180" : ""
                          }`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </button>
                      {showSystemPromptPreview && (
                        <div className="ios-collapse-in mt-2 rounded-[10px] bg-black/45 p-2.5 text-[11px] text-[#A1A1AA] leading-relaxed whitespace-pre-wrap">
                          {WRITING_STYLE_PROMPTS[effectiveStyle]}
                        </div>
                      )}
                    </div>
                  ) : !tierLimits.allowCustomSystemPrompt ? (
                    <div className="pt-2 border-t border-[#38383A]/50">
                      <div className="rounded-[12px] bg-[#2C2C2E]/70 p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <Lock
                            className="w-3.5 h-3.5 text-[#8E8E93] shrink-0"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <p className="text-[12px] text-[#EBEBF5] leading-snug">
                            Custom system prompts require Shinobi
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenUpgradeModal}
                          className="ios-press h-8 px-3 rounded-[10px] bg-[#2C2C2E] hover:bg-[#3A3A3C] border border-white/[0.08] text-[#EBEBF5] text-[11.5px] font-medium shrink-0"
                        >
                          View plans
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1 border-t border-[#38383A]/50">
                      <textarea
                        id="custom-system-prompt"
                        aria-label="Custom system prompt"
                        rows={4}
                        maxLength={8000}
                        value={customPromptDraft}
                        onChange={(e) => setCustomPromptDraft(e.target.value)}
                        placeholder="Enter custom system prompt instructions…"
                        className="w-full rounded-[10px] bg-[#2C2C2E] p-2.5 text-[13px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                      />
                      <button
                        type="button"
                        disabled={savingPrompt}
                        onClick={async () => {
                          setSavingPrompt(true);
                          try {
                            await onUpdateGlobalSettings({
                              customSystemPrompt: customPromptDraft,
                            });
                          } finally {
                            setSavingPrompt(false);
                          }
                        }}
                        className="ios-press h-8 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-semibold text-[#0A84FF]"
                      >
                        {savingPrompt ? "Saving…" : "Save custom prompt"}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Samplers */}
              <section className="space-y-1.5">
                <div className="px-2 flex items-center justify-between">
                  <h3 className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#8E8E93] flex items-center gap-1.5">
                    <span>Samplers</span>
                    {!tierLimits.allowAdvancedSamplers && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8E8E93] normal-case tracking-normal">
                        <Lock className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                        <span>Shinobi</span>
                      </span>
                    )}
                  </h3>
                  {tierLimits.allowAdvancedSamplers && (
                    <button
                      type="button"
                      onClick={handleResetSamplers}
                      className="ios-press text-[12px] font-medium text-[#0A84FF] hover:text-[#409CFF] inline-flex items-center gap-1"
                    >
                      <RotateCcw
                        className="w-3 h-3"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <div className="rounded-[14px] bg-[#1C1C1E] p-3.5 space-y-3.5">
                  {tierLimits.allowAdvancedSamplers ? (
                    <>
                      <label
                        htmlFor="sampler-override-toggle"
                        className="flex items-center justify-between pb-2.5 border-b border-[#38383A]/50 cursor-pointer select-none"
                      >
                        <span className="text-[13.5px] text-white">
                          Override for this chat
                        </span>
                        <span className="relative inline-flex items-center">
                          <input
                            id="sampler-override-toggle"
                            type="checkbox"
                            checked={chat.useSamplerOverride}
                            onChange={(e) =>
                              void onUpdateChatOverrides({
                                useSamplerOverride: e.target.checked,
                              })
                            }
                            className="sr-only peer"
                          />
                          <span className="w-[42px] h-[25px] rounded-full bg-[#39393D] peer-checked:bg-[#30D158] transition-colors duration-200" />
                          <span className="absolute left-[2px] top-[2px] w-[21px] h-[21px] rounded-full bg-white shadow transition-transform duration-[260ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] peer-checked:translate-x-[17px]" />
                        </span>
                      </label>

                      <SamplerSlider
                        id="sampler-temp"
                        label="Temperature"
                        value={effectiveSamplers.temperature}
                        min={0}
                        max={2}
                        step={0.05}
                        onChange={(v) => handleSamplerChange("temperature", v)}
                      />
                      <SamplerSlider
                        id="sampler-minp"
                        label="Min P"
                        value={effectiveSamplers.minP}
                        min={0}
                        max={0.5}
                        step={0.01}
                        onChange={(v) => handleSamplerChange("minP", v)}
                      />
                      <SamplerSlider
                        id="sampler-topp"
                        label="Top P"
                        value={effectiveSamplers.topP}
                        min={0.1}
                        max={1}
                        step={0.02}
                        onChange={(v) => handleSamplerChange("topP", v)}
                      />
                      <SamplerSlider
                        id="sampler-rep"
                        label="Repetition penalty"
                        value={effectiveSamplers.repetitionPenalty}
                        min={0.9}
                        max={1.5}
                        step={0.01}
                        onChange={(v) => handleSamplerChange("repetitionPenalty", v)}
                      />
                      <SamplerSlider
                        id="sampler-max"
                        label="Max response tokens"
                        value={effectiveSamplers.maxTokens}
                        min={64}
                        max={4096}
                        step={64}
                        integer
                        onChange={(v) => handleSamplerChange("maxTokens", v)}
                      />
                      <SamplerSlider
                        id="sampler-ctx"
                        label="Context limit"
                        value={effectiveSamplers.contextLimit}
                        min={2048}
                        max={tierLimits.contextLimit}
                        step={1024}
                        integer
                        onChange={(v) => handleSamplerChange("contextLimit", v)}
                      />
                      <div className="flex items-center justify-end gap-1.5 pt-0.5">
                        {[12288, 16384, 24576, 32768].map((val) => {
                          const active = effectiveSamplers.contextLimit === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() =>
                                handleSamplerChange("contextLimit", val)
                              }
                              className={`ios-press px-2.5 py-1 rounded-full text-[11px] font-mono tabular-nums ${
                                active
                                  ? "bg-[#0A84FF]/20 text-[#0A84FF] font-semibold"
                                  : "bg-[#2C2C2E] text-[#8E8E93] hover:text-white"
                              }`}
                            >
                              {Math.round(val / 1024)}K
                            </button>
                          );
                        })}
                      </div>
                      <p className="pt-2 border-t border-white/[0.06] text-[11px] text-[#8E8E93]">
                        Model: Our best model (included in Shinobi)
                      </p>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="space-y-3 opacity-50 pointer-events-none select-none">
                        <SamplerSlider
                          id="sampler-temp-locked"
                          label="Temperature"
                          value={DEFAULT_SAMPLERS.temperature}
                          min={0}
                          max={2}
                          step={0.05}
                          disabled
                          onChange={() => {}}
                        />
                        <SamplerSlider
                          id="sampler-topp-locked"
                          label="Top P"
                          value={DEFAULT_SAMPLERS.topP}
                          min={0.1}
                          max={1}
                          step={0.02}
                          disabled
                          onChange={() => {}}
                        />
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="text-[#EBEBF5]">Story memory</span>
                          <span className="font-mono tabular-nums text-[#8E8E93]">
                            {tierLimits.contextLimit.toLocaleString()} tok
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="px-2.5 py-1 rounded-[8px] bg-[#2C2C2E] text-[#EBEBF5] text-[11px] font-mono tabular-nums font-medium">
                          12,288 tok
                        </span>
                        <button
                          type="button"
                          onClick={onOpenUpgradeModal}
                          className="ios-press px-2.5 py-1 rounded-[8px] bg-[#2C2C2E] text-[#8E8E93] hover:text-white text-[11px] font-mono tabular-nums inline-flex items-center gap-1"
                        >
                          <Lock className="w-2.5 h-2.5" strokeWidth={1.5} aria-hidden="true" />
                          <span>32,768 tok</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenUpgradeModal}
                        className="ios-press w-full h-9 rounded-[10px] bg-[#2C2C2E] hover:bg-[#3A3A3C] border border-white/[0.08] text-[#EBEBF5] text-[12px] font-medium flex items-center justify-center gap-1.5"
                      >
                        <Lock className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={1.5} aria-hidden="true" />
                        <span>Unlock samplers &amp; 32,768 tok</span>
                      </button>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}

interface SamplerSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
  disabled?: boolean;
  onChange: (val: number) => void;
}

function SamplerSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  integer,
  disabled,
  onChange,
}: SamplerSliderProps) {
  const [localVal, setLocalVal] = useState(value);

  useEffect(() => {
    setLocalVal(value);
  }, [value]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[13px]">
        <label htmlFor={id} className="text-[#EBEBF5]">
          {label}
        </label>
        <span className="font-mono tabular-nums text-[#8E8E93]">
          {integer ? Math.round(localVal) : localVal.toFixed(2)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={localVal}
        disabled={disabled}
        onChange={(e) => setLocalVal(Number(e.target.value))}
        onMouseUp={() => onChange(localVal)}
        onTouchEnd={() => onChange(localVal)}
        onKeyUp={() => onChange(localVal)}
        className={`w-full ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
      />
    </div>
  );
}
