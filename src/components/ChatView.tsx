"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  GitFork,
  History,
  Loader2,
  Lock,
  PanelRight,
  PenLine,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import {
  ApiPreset,
  applyMemorySyncBatch,
  addChatMemory,
  appendMessage,
  CharacterCard,
  ChatMemory,
  ChatMessage,
  ChatSession,
  deleteChatMemory,
  deleteMessagesFromOrder,
  deleteSingleMessage,
  fetchMessagePage,
  forkChatFromMessage,
  generateDocId,
  subscribeChatMemories,
  subscribeMessageRealtime,
  updateChatMemory,
  updateChatMetadata,
  updateChatOverrides,
  updateMessageActiveSwipe,
  updateMessageSwipes,
  UserPersona,
  UserSettings,
} from "@/lib/appwrite/schema";
import { fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import { reportClientError } from "@/lib/errors";
import {
  DEFAULT_FREE_SNAPSHOT,
  UserTierSnapshot,
} from "@/lib/tiers/config";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import {
  buildPromptMessages,
  dedupeContinuation,
  DEFAULT_SAMPLERS,
  findCleanStopCutoff,
  LiveMindState,
  normalizeRoleplayAsterisks,
  parseLiveMindState,
  ReplyLengthMode,
  SamplerSettings,
  serializeLiveMindState,
  splitIntoChatSegments,
  stripMetaDirectives,
  StyleOverride,
  substitutePlaceholders,
} from "@/lib/llm/config";
import { consumeChatSSE } from "@/lib/llm/sse";
import { AvatarBadge } from "@/components/AvatarBadge";
import { InspectorPanel } from "@/components/InspectorPanel";
import { IosSegmentedControl } from "@/components/IosSegmentedControl";
import { PersonaPickerPopover } from "@/components/PersonaPickerPopover";
import { ChatExportPopover } from "@/components/ChatExportPopover";
import {
  AssistantMessageFlow,
  ChatMessageSegments,
} from "@/components/ChatMessageSegments";

interface ChatViewProps {
  uid: string;
  chat: ChatSession | null;
  character: CharacterCard | null;
  characterChats: ChatSession[];
  personas: UserPersona[];
  settings: UserSettings | null;
  activePreset: ApiPreset | null;
  onSelectChat: (chatId: string) => void;
  onNewChatForCharacter: (character: CharacterCard) => Promise<void>;
  onSelectPersona: (personaId: string) => Promise<void>;
  onUpdateGlobalSettings: (
    patch: Partial<Pick<UserSettings, "writingStyle" | "customSystemPrompt">>
  ) => Promise<void>;
  onUpdatePresetSamplers: (patch: Partial<SamplerSettings>) => Promise<void>;
  onDeleteChat: (chat: ChatSession) => void;
  onSavePersona: (
    input: { name: string; description: string },
    existingId?: string
  ) => Promise<string>;
  onDeletePersona: (id: string) => Promise<void>;
  onGoToPersonas: () => void;
  onGoToStudio: (characterId?: string) => void;
  tierSnapshot: UserTierSnapshot | null;
  tierLoading: boolean;
  onOpenUpgradeModal: () => void;
  onApplyQuotaHeaders: (headers: Headers) => void;
  onTierSnapshotUpdate: (next: UserTierSnapshot) => void;
}

export function ChatView({
  uid,
  chat,
  character,
  characterChats,
  personas,
  settings,
  activePreset,
  onSelectChat,
  onNewChatForCharacter,
  onSelectPersona,
  onUpdateGlobalSettings,
  onUpdatePresetSamplers,
  onDeleteChat,
  onSavePersona,
  onDeletePersona,
  onGoToPersonas,
  onGoToStudio,
  tierSnapshot,
  tierLoading,
  onOpenUpgradeModal,
  onApplyQuotaHeaders,
  onTierSnapshotUpdate,
}: ChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinnedMemories, setPinnedMemories] = useState<ChatMemory[]>([]);
  const [autoMemory, setAutoMemory] = useState(true);
  const [autoSummary, setAutoSummary] = useState(true);
  const [scanningMemory, setScanningMemory] = useState(false);
  const [autoSummarizing, setAutoSummarizing] = useState(false);
  const [inputText, setInputText] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingMode, setStreamingMode] = useState<"new" | "regenerate" | "continue" | null>(null);
  const [streamingTargetId, setStreamingTargetId] = useState<string | null>(null);
  const [streamContent, setStreamContent] = useState("");
  const [streamError, setStreamError] = useState<string | null>(null);
  const [quotaNotice, setQuotaNotice] = useState<{
    code: "DAILY_LIMIT" | "FAIR_USE_LIMIT" | "RATE_LIMIT";
    message: string;
  } | null>(null);

  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<"choose" | "manual" | "inspire">("choose");
  const [editingMsgText, setEditingMsgText] = useState("");
  const [inspireText, setInspireText] = useState("");
  const [inspiringUser, setInspiringUser] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [justRenamedTitle, setJustRenamedTitle] = useState(false);
  const headerRenameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [mobileInspector, setMobileInspector] = useState(false);
  const [mobileInspectorMounted, setMobileInspectorMounted] = useState(false);
  const [mobileInspectorClosing, setMobileInspectorClosing] = useState(false);
  const mobileInspectorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (mobileInspectorTimerRef.current) {
      clearTimeout(mobileInspectorTimerRef.current);
      mobileInspectorTimerRef.current = null;
    }
    if (mobileInspector) {
      setMobileInspectorMounted(true);
      setMobileInspectorClosing(false);
    } else if (mobileInspectorMounted) {
      setMobileInspectorClosing(true);
      mobileInspectorTimerRef.current = setTimeout(() => {
        setMobileInspectorMounted(false);
        setMobileInspectorClosing(false);
        mobileInspectorTimerRef.current = null;
      }, 215);
    }
  }, [mobileInspector, mobileInspectorMounted]);

  useEffect(() => {
    return () => {
      if (mobileInspectorTimerRef.current) clearTimeout(mobileInspectorTimerRef.current);
    };
  }, []);
  const [replyLength, setReplyLength] = useState<ReplyLengthMode>("medium");
  const [rewindTarget, setRewindTarget] = useState<ChatMessage | null>(null);
  const [rewindingFromOrder, setRewindingFromOrder] = useState<number | null>(null);
  const [exitingMsgIds, setExitingMsgIds] = useState<Set<string>>(new Set());
  const [composerCatching, setComposerCatching] = useState(false);
  const [swipeDirByMsg, setSwipeDirByMsg] = useState<Record<string, "left" | "right">>({});
  const swipeSaveTimersRef = useRef<
    Map<string, { timer: ReturnType<typeof setTimeout>; flush: () => void }>
  >(new Map());
  const composerCatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const PAGE_SIZE = 50;
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [initialLoadingMsgs, setInitialLoadingMsgs] = useState(false);
  const [forking, setForking] = useState(false);
  const loadingOlderRef = useRef(false);
  const exportMessagesCacheRef = useRef<{
    key: string;
    messages: ChatMessage[];
  } | null>(null);
  const pendingPrependScrollRef = useRef<{
    prevScrollHeight: number;
    prevScrollTop: number;
  } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("roctune_reply_length");
      if (saved === "short" || saved === "medium" || saved === "full") {
        setReplyLength(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleChangeReplyLength = (mode: ReplyLengthMode) => {
    const allowed = (tierSnapshot ?? DEFAULT_FREE_SNAPSHOT).limits.allowedReplyLengths;
    if (!allowed.includes(mode)) {
      onOpenUpgradeModal();
      return;
    }
    setReplyLength(mode);
    try {
      localStorage.setItem("roctune_reply_length", mode);
    } catch {
      // Ignore storage errors
    }
  };

  const abortRef = useRef<AbortController | null>(null);
  const memorySyncAbortRef = useRef<AbortController | null>(null);
  const activeChatIdRef = useRef<string | null>(chat?.id ?? null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionMenuRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const turnsSinceExtractRef = useRef(0);
  const lastAutoSummaryMsgCountRef = useRef(0);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const historyHydratedRef = useRef(false);
  const [freshUserMsgIds, setFreshUserMsgIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!inputText) {
      el.style.height = "32px";
      return;
    }
    el.style.height = "32px";
    el.style.height = `${Math.min(144, Math.max(32, el.scrollHeight))}px`;
  }, [inputText]);

  const scrollToBottom = (force = false) => {
    const el = feedRef.current;
    if (!el) return;
    if (force || isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  };

  const chatId = chat?.id ?? null;
  const chatTitle = chat?.title ?? "";
  activeChatIdRef.current = chatId;

  useEffect(() => {
    if (!sessionMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        sessionMenuRef.current &&
        !sessionMenuRef.current.contains(e.target as Node)
      ) {
        setSessionMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSessionMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [sessionMenuOpen]);

  useEffect(() => {
    turnsSinceExtractRef.current = 0;
    lastAutoSummaryMsgCountRef.current = 0;
    memorySyncAbortRef.current?.abort();
    memorySyncAbortRef.current = null;
    setRewindTarget(null);
    setRewindingFromOrder(null);
    setExitingMsgIds(new Set());
    setJustRenamedTitle(false);
    setSwipeDirByMsg({});
    seenMsgIdsRef.current.clear();
    historyHydratedRef.current = false;
    setFreshUserMsgIds(new Set());
    setHasMoreOlder(false);
    setLoadingOlder(false);
    loadingOlderRef.current = false;
    exportMessagesCacheRef.current = null;
    pendingPrependScrollRef.current = null;
    if (!chatId) {
      setMessages([]);
      setPinnedMemories([]);
      setInitialLoadingMsgs(false);
      return;
    }

    let cancelled = false;
    setInitialLoadingMsgs(true);

    void fetchMessagePage(uid, chatId, { limit: PAGE_SIZE })
      .then((page) => {
        if (cancelled) return;
        historyHydratedRef.current = true;
        page.messages.forEach((m) => seenMsgIdsRef.current.add(m.id));
        setMessages(page.messages);
        setHasMoreOlder(page.hasMore);
        setInitialLoadingMsgs(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setStreamError(reportClientError("NOR-202", err));
        setInitialLoadingMsgs(false);
      });

    const unsubMsgs = subscribeMessageRealtime(uid, chatId, {
      onUpsert: (incoming) => {
        if (!seenMsgIdsRef.current.has(incoming.id)) {
          seenMsgIdsRef.current.add(incoming.id);
          if (incoming.role === "USER") {
            setFreshUserMsgIds((prev) => {
              const next = new Set(prev);
              next.add(incoming.id);
              return next;
            });
          }
        }
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === incoming.id);
          if (idx !== -1) {
            const existing = prev[idx];
            if (existing.updatedAt > incoming.updatedAt) {
              return prev;
            }
            if (
              existing.updatedAt === incoming.updatedAt &&
              existing.activeSwipeIndex === incoming.activeSwipeIndex &&
              existing.swipes.length === incoming.swipes.length
            ) {
              return prev;
            }
            const next = [...prev];
            next[idx] = incoming;
            return next;
          }
          if (prev.length > 0 && incoming.orderIndex < prev[0].orderIndex) {
            return prev;
          }
          const next = [...prev, incoming];
          next.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
          return next;
        });
      },
      onDelete: (messageId) => {
        setMessages((prev) =>
          prev.some((m) => m.id === messageId)
            ? prev.filter((m) => m.id !== messageId)
            : prev
        );
      },
      onError: (err) => setStreamError(reportClientError("NOR-202", err)),
    });

    const unsubMems = subscribeChatMemories(
      uid,
      chatId,
      (list) => setPinnedMemories(list),
      (err) => setStreamError(reportClientError("NOR-202", err))
    );
    return () => {
      cancelled = true;
      memorySyncAbortRef.current?.abort();
      if (composerCatchTimerRef.current) {
        clearTimeout(composerCatchTimerRef.current);
      }
      if (headerRenameTimerRef.current) {
        clearTimeout(headerRenameTimerRef.current);
      }
      swipeSaveTimersRef.current.forEach((entry) => {
        clearTimeout(entry.timer);
        entry.flush();
      });
      swipeSaveTimersRef.current.clear();
      unsubMsgs();
      unsubMems();
    };
  }, [uid, chatId]);

  useEffect(() => {
    if (chatTitle) {
      setTitleDraft(chatTitle);
    }
  }, [chatTitle]);

  useLayoutEffect(() => {
    isNearBottomRef.current = true;
    scrollToBottom(true);
  }, [chat?.id]);

  useEffect(() => {
    if (!chatId) return;
    const rafId = requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(rafId);
  }, [chatId]);

  useLayoutEffect(() => {
    if (pendingPrependScrollRef.current && feedRef.current) {
      const { prevScrollHeight, prevScrollTop } = pendingPrependScrollRef.current;
      pendingPrependScrollRef.current = null;
      feedRef.current.scrollTop =
        prevScrollTop + (feedRef.current.scrollHeight - prevScrollHeight);
      return;
    }
    scrollToBottom(false);
  }, [messages.length, streamContent, streaming]);

  const loadOlderMessages = async () => {
    if (!chatId || loadingOlderRef.current || !hasMoreOlder || messages.length === 0) {
      return;
    }
    const targetChatId = chatId;
    const oldestOrder = messages[0].orderIndex;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const page = await fetchMessagePage(uid, targetChatId, {
        limit: PAGE_SIZE,
        beforeOrderIndex: oldestOrder,
      });
      if (activeChatIdRef.current !== targetChatId) return;
      const el = feedRef.current;
      if (el) {
        pendingPrependScrollRef.current = {
          prevScrollHeight: el.scrollHeight,
          prevScrollTop: el.scrollTop,
        };
      }
      page.messages.forEach((m) => seenMsgIdsRef.current.add(m.id));
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const uniqueOlder = page.messages.filter((m) => !existingIds.has(m.id));
        return uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
      });
      setHasMoreOlder(page.hasMore);
    } catch (err) {
      if (activeChatIdRef.current === targetChatId) {
        setStreamError(reportClientError("NOR-202", err));
      }
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const resolveAllMessagesForExport = async (
    onProgress?: (loaded: number) => void
  ): Promise<ChatMessage[]> => {
    if (!chat) return [];
    if (!hasMoreOlder) return messages;

    const firstId = messages[0]?.id ?? "";
    const lastMsg = messages[messages.length - 1];
    const cacheKey = `${chat.id}:${messages.length}:${firstId}:${lastMsg?.id ?? ""}:${lastMsg?.updatedAt ?? 0}`;
    if (exportMessagesCacheRef.current?.key === cacheKey) {
      return exportMessagesCacheRef.current.messages;
    }

    const byId = new Map<string, ChatMessage>();
    for (const m of messages) {
      byId.set(m.id, m);
    }

    let cursorOrder = messages[0]?.orderIndex ?? 0;
    const targetChatId = chat.id;
    onProgress?.(byId.size);

    for (let i = 0; i < 50; i += 1) {
      const page = await fetchMessagePage(uid, targetChatId, {
        limit: 100,
        beforeOrderIndex: cursorOrder,
      });
      if (activeChatIdRef.current !== targetChatId) {
        return [];
      }
      if (page.messages.length === 0) break;
      for (const m of page.messages) {
        byId.set(m.id, m);
      }
      onProgress?.(byId.size);

      const nextCursor = page.messages[0].orderIndex;
      if (!page.hasMore || nextCursor >= cursorOrder) break;
      cursorOrder = nextCursor;
    }

    const sorted = Array.from(byId.values()).sort(
      (a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt
    );
    exportMessagesCacheRef.current = { key: cacheKey, messages: sorted };
    return sorted;
  };

  const activePersona = useMemo(() => {
    if (!settings?.activePersonaId) return null;
    return personas.find((p) => p.id === settings.activePersonaId) ?? null;
  }, [personas, settings?.activePersonaId]);

  const resolvedTier = tierSnapshot ?? DEFAULT_FREE_SNAPSHOT;
  const tierLimits = resolvedTier.limits;
  const effectiveReplyLength: ReplyLengthMode =
    tierLimits.allowedReplyLengths.includes(replyLength)
      ? replyLength
      : tierLimits.defaultReplyLength;
  const isAtDailyLimit =
    !tierLoading &&
    Boolean(tierSnapshot) &&
    !resolvedTier.isUnlimited &&
    resolvedTier.remaining === 0;

  const effectiveSamplers: SamplerSettings = useMemo(() => {
    if (!tierLimits.allowAdvancedSamplers) {
      return {
        ...DEFAULT_SAMPLERS,
        contextLimit: tierLimits.contextLimit,
      };
    }

    const base: SamplerSettings = activePreset
      ? {
          temperature: activePreset.temperature,
          minP: activePreset.minP,
          topP: activePreset.topP,
          repetitionPenalty: activePreset.repetitionPenalty,
          maxTokens: activePreset.maxTokens,
          contextLimit: Math.min(activePreset.contextLimit, tierLimits.contextLimit),
        }
      : { ...DEFAULT_SAMPLERS, contextLimit: Math.min(DEFAULT_SAMPLERS.contextLimit, tierLimits.contextLimit) };

    if (!chat || !chat.useSamplerOverride) return base;
    return {
      temperature: chat.temperatureOverride,
      minP: chat.minPOverride,
      topP: chat.topPOverride,
      repetitionPenalty: chat.repetitionPenaltyOverride,
      maxTokens: chat.maxTokensOverride,
      contextLimit: base.contextLimit,
    };
  }, [activePreset, chat, tierLimits.allowAdvancedSamplers, tierLimits.contextLimit]);

  const rawEffectiveStyle =
    !chat || chat.styleOverride === "INHERIT"
      ? (settings?.writingStyle ?? "GROUNDED_MODERN")
      : chat.styleOverride;
  const effectiveStyle =
    rawEffectiveStyle === "CUSTOM" && !tierLimits.allowCustomSystemPrompt
      ? "GROUNDED_MODERN"
      : rawEffectiveStyle;
  const shouldNormalizeAsterisks = effectiveStyle !== "CUSTOM";

  const activeCardData = useMemo(() => {
    if (character) return character;
    return {
      id: chat?.characterId ?? "unknown",
      cardType: "CHARACTER" as const,
      name: chat?.characterName ?? "Character",
      tagline: "",
      personality: "",
      backstory: "",
      appearance: "",
      scenario: "",
      firstMessage: "",
      exampleDialogues: "",
      tags: [],
      customRules: "",
      avatarType: "INITIALS" as const,
      avatarValue: "",
      avatarColorHex: "#0A84FF",
      createdAt: 0,
      updatedAt: 0,
    };
  }, [character, chat]);

  const KEEP_RECENT_AFTER_SUMMARY = 6;
  const summaryCutoffOrder = chat?.summaryUpToOrder ?? -1;

  const contextMessages = useMemo(
    () =>
      messages
        .filter((m) => m.orderIndex > summaryCutoffOrder)
        .map((m) => ({
          role: m.role,
          content: m.swipes[m.activeSwipeIndex] ?? "",
          orderIndex: m.orderIndex,
        })),
    [messages, summaryCutoffOrder]
  );

  const promptAssembly = useMemo(() => {
    if (!chat) {
      return {
        messages: [],
        breakdown: {
          systemTokens: 0,
          memoryTokens: 0,
          authorsNoteTokens: 0,
          historyTokens: 0,
          totalTokens: 0,
          contextLimit: effectiveSamplers.contextLimit,
          reserveTokens: effectiveSamplers.maxTokens + 256,
          droppedCount: 0,
        },
      };
    }

    return buildPromptMessages({
      writingStyle:
        !tierLimits.allowCustomSystemPrompt && settings?.writingStyle === "CUSTOM"
          ? "GROUNDED_MODERN"
          : (settings?.writingStyle ?? "GROUNDED_MODERN"),
      styleOverride:
        !tierLimits.allowCustomSystemPrompt && chat.styleOverride === "CUSTOM"
          ? "GROUNDED_MODERN"
          : chat.styleOverride,
      customSystemPrompt: tierLimits.allowCustomSystemPrompt
        ? (settings?.customSystemPrompt ?? "")
        : "",
      character: activeCardData,
      persona: activePersona,
      memorySummary: tierLimits.allowMemory ? chat.memorySummary : "",
      pinnedMemories: tierLimits.allowMemory ? pinnedMemories.map((m) => m.text) : [],
      liveState: tierLimits.allowMemory ? chat.liveState : null,
      authorsNote: tierLimits.allowMemory ? chat.authorsNote : "",
      messages: contextMessages,
      samplers: effectiveSamplers,
      replyLength: effectiveReplyLength,
    });
  }, [
    chat,
    settings,
    activeCardData,
    activePersona,
    pinnedMemories,
    contextMessages,
    effectiveSamplers,
    effectiveReplyLength,
    tierLimits.allowCustomSystemPrompt,
    tierLimits.allowMemory,
  ]);

  if (!chat) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-black">
        <div className="max-w-md rounded-[22px] bg-[#1C1C1E] p-8 space-y-4">
          <h2 className="text-[22px] font-bold tracking-[-0.02em] text-white">
            No active conversation
          </h2>
          <p className="text-[14px] text-[#8E8E93] leading-relaxed">
            Pick an existing chat from the sidebar or open Characters to create a card and start a new conversation.
          </p>
          <button
            type="button"
            onClick={() => onGoToStudio()}
            className="h-10 px-5 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] active:scale-[0.98] text-white text-[13px] font-semibold inline-flex items-center gap-2 transition-[background-color,transform]"
          >
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            <span>Open Characters</span>
          </button>
        </div>
      </div>
    );
  }

  const runCompletion = async (opts: {
    historyMessages: Array<{
      role: "USER" | "ASSISTANT";
      content: string;
      orderIndex?: number;
    }>;
    mode: "new" | "regenerate" | "continue";
    targetMessage?: ChatMessage;
    nextOrderIndex?: number;
    inspireDirective?: { targetRole: "USER" | "ASSISTANT"; direction: string };
  }) => {
    setStreamError(null);
    setQuotaNotice(null);
    setStreaming(true);
    setStreamingMode(opts.mode);
    setStreamingTargetId(opts.targetMessage?.id ?? null);
    setStreamContent("");

    const controller = new AbortController();
    abortRef.current = controller;

    const { messages: openAiMessages } = buildPromptMessages({
      writingStyle:
        !tierLimits.allowCustomSystemPrompt && settings?.writingStyle === "CUSTOM"
          ? "GROUNDED_MODERN"
          : (settings?.writingStyle ?? "GROUNDED_MODERN"),
      styleOverride:
        !tierLimits.allowCustomSystemPrompt && chat.styleOverride === "CUSTOM"
          ? "GROUNDED_MODERN"
          : chat.styleOverride,
      customSystemPrompt: tierLimits.allowCustomSystemPrompt
        ? (settings?.customSystemPrompt ?? "")
        : "",
      character: activeCardData,
      persona: activePersona,
      memorySummary: tierLimits.allowMemory ? chat.memorySummary : "",
      pinnedMemories: tierLimits.allowMemory ? pinnedMemories.map((m) => m.text) : [],
      liveState: tierLimits.allowMemory ? chat.liveState : null,
      authorsNote: tierLimits.allowMemory ? chat.authorsNote : "",
      messages: opts.historyMessages,
      samplers: effectiveSamplers,
      replyLength: effectiveReplyLength,
      continueMode: opts.mode === "continue",
      inspireDirective: opts.inspireDirective,
    });

    const rawCappedMaxTokens =
      opts.mode === "continue"
        ? effectiveReplyLength === "short"
          ? 220
          : 340
        : effectiveReplyLength === "short"
        ? Math.min(Math.max(effectiveSamplers.maxTokens, 280), 280)
        : effectiveReplyLength === "medium"
        ? Math.max(effectiveSamplers.maxTokens, 480)
        : Math.max(effectiveSamplers.maxTokens, 760);

    const cappedMaxTokens = Math.min(
      rawCappedMaxTokens,
      tierLimits.maxReplyTokens
    );

    const maxSentences =
      opts.mode === "continue"
        ? 0
        : effectiveReplyLength === "short"
        ? 5
        : 0;

    const streamOnce = async (samplersOverride: SamplerSettings) => {
      const res = await fetchWithAppwriteAuth("/api/llm/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: openAiMessages,
          samplers: samplersOverride,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (errBody?.tierSnapshot) {
          onTierSnapshotUpdate(errBody.tierSnapshot as UserTierSnapshot);
        }
        if (
          res.status === 429 &&
          (errBody?.code === "DAILY_LIMIT" ||
            errBody?.code === "FAIR_USE_LIMIT" ||
            errBody?.code === "RATE_LIMIT")
        ) {
          const noticeErr = new Error(errBody.error || "Message limit reached.");
          (noticeErr as Error & { quotaCode?: string }).quotaCode = errBody.code;
          throw noticeErr;
        }
        throw new Error(errBody?.error || `LLM server returned ${res.status}`);
      }

      onApplyQuotaHeaders(res.headers);

      return consumeChatSSE(
        res,
        (acc) => {
          const cleaned = stripMetaDirectives(acc);
          setStreamContent(
            shouldNormalizeAsterisks
              ? normalizeRoleplayAsterisks(cleaned, { isStreaming: true })
              : cleaned
          );
        },
        maxSentences > 0
          ? (acc) => findCleanStopCutoff(stripMetaDirectives(acc), maxSentences)
          : undefined
      );
    };

    try {
      const baseAttemptSamplers: SamplerSettings = {
        ...effectiveSamplers,
        maxTokens: cappedMaxTokens,
      };
      let result = await streamOnce(baseAttemptSamplers);
      let rawFinal = stripMetaDirectives(result.content).trim();
      const wordCount = rawFinal.split(/\s+/).filter(Boolean).length;

      // Auto-retry once if the model hiccupped with an empty reply (or a 1-2 word dud in non-continue mode)
      const shouldRetryEmptyOrDud =
        !result.aborted &&
        (!rawFinal ||
          (opts.mode !== "continue" && rawFinal.length < 12 && wordCount <= 2));
      if (shouldRetryEmptyOrDud) {
        setStreamContent("");
        result = await streamOnce({
          ...baseAttemptSamplers,
          temperature: Math.min(1.2, Math.max(effectiveSamplers.temperature, 1.0) + 0.08),
          minP: Math.min(effectiveSamplers.minP, 0.05),
          repetitionPenalty: Math.min(effectiveSamplers.repetitionPenalty, 1.07),
        });
        const retryText = stripMetaDirectives(result.content).trim();
        if (retryText.length > rawFinal.length) {
          rawFinal = retryText;
        }
      }

      if (!rawFinal) {
        if (!result.aborted) {
          setStreamError(reportClientError("NOR-301", new Error("Model returned an empty reply")));
        }
        return;
      }
      const finalChunk = shouldNormalizeAsterisks
        ? normalizeRoleplayAsterisks(rawFinal)
        : rawFinal;

      if (opts.mode === "regenerate" && opts.targetMessage) {
        const targetId = opts.targetMessage.id;
        const updatedSwipes = [...opts.targetMessage.swipes, finalChunk].slice(-30);
        const nextIdx = updatedSwipes.length - 1;
        const now = Date.now();
        const isLastTarget = messages[messages.length - 1]?.id === targetId;

        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetId
              ? { ...m, swipes: updatedSwipes, activeSwipeIndex: nextIdx, updatedAt: now }
              : m
          )
        );
        void updateMessageSwipes(
          uid,
          chat.id,
          targetId,
          updatedSwipes,
          nextIdx,
          isLastTarget ? finalChunk : undefined,
          now
        ).catch((err) => setStreamError(reportClientError("NOR-202", err)));
      } else if (opts.mode === "continue" && opts.targetMessage) {
        const targetId = opts.targetMessage.id;
        const existingText =
          opts.targetMessage.swipes[opts.targetMessage.activeSwipeIndex] ?? "";
        const deduped = dedupeContinuation(existingText, finalChunk);
        if (!deduped) return;
        const separator =
          existingText.endsWith(" ") || existingText.endsWith("\n") ? "" : " ";
        const rawMerged = `${existingText}${separator}${deduped}`;
        const merged = shouldNormalizeAsterisks
          ? normalizeRoleplayAsterisks(rawMerged)
          : rawMerged;
        const updatedSwipes = [...opts.targetMessage.swipes];
        const targetSwipeIdx = opts.targetMessage.activeSwipeIndex;
        updatedSwipes[targetSwipeIdx] = merged;
        const now = Date.now();

        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetId
              ? { ...m, swipes: updatedSwipes, updatedAt: now }
              : m
          )
        );
        void updateMessageSwipes(
          uid,
          chat.id,
          targetId,
          updatedSwipes,
          targetSwipeIdx,
          merged,
          now
        ).catch((err) => setStreamError(reportClientError("NOR-202", err)));

        const continuedHistory = opts.historyMessages.map((m, idx) =>
          idx === opts.historyMessages.length - 1
            ? { ...m, content: merged }
            : m
        );
        turnsSinceExtractRef.current += 1;
        if (tierLimits.allowMemory && autoMemory && turnsSinceExtractRef.current >= 4) {
          turnsSinceExtractRef.current = 0;
          void syncMemoryAndState(continuedHistory, {
            manual: false,
            allowPinned: true,
          });
        }
      } else {
        const fallbackOrder =
          messages.length > 0
            ? Math.max(...messages.map((m) => m.orderIndex)) + 1
            : opts.historyMessages.length;
        const maxOrder = opts.nextOrderIndex ?? fallbackOrder;
        const assistantMsgId = generateDocId();
        const now = Date.now();
        seenMsgIdsRef.current.add(assistantMsgId);
        const optimisticAssistant: ChatMessage = {
          id: assistantMsgId,
          role: "ASSISTANT",
          swipes: [finalChunk],
          activeSwipeIndex: 0,
          orderIndex: maxOrder,
          createdAt: now,
          updatedAt: now,
        };
        setMessages((prev) => [...prev, optimisticAssistant]);

        void appendMessage(uid, chat.id, {
          id: assistantMsgId,
          role: "ASSISTANT",
          content: finalChunk,
          orderIndex: maxOrder,
          timestamp: now,
        }).catch((err) => setStreamError(reportClientError("NOR-202", err)));

        const fullHistory = [
          ...opts.historyMessages,
          { role: "ASSISTANT" as const, content: finalChunk, orderIndex: maxOrder },
        ];

        turnsSinceExtractRef.current += 1;
        if (tierLimits.allowMemory && autoMemory && turnsSinceExtractRef.current >= 4) {
          turnsSinceExtractRef.current = 0;
          void syncMemoryAndState(fullHistory, {
            manual: false,
            allowPinned: true,
          });
        }

        if (tierLimits.allowMemory) {
          void runAutoSummaryIfNeeded(fullHistory);
        }
      }
    } catch (err) {
      const quotaCode =
        err instanceof Error
          ? (err as Error & { quotaCode?: string }).quotaCode
          : undefined;
      if (
        quotaCode === "DAILY_LIMIT" ||
        quotaCode === "FAIR_USE_LIMIT" ||
        quotaCode === "RATE_LIMIT"
      ) {
        setQuotaNotice({
          code: quotaCode,
          message: err instanceof Error ? err.message : "Message limit reached.",
        });
      } else if (!(err instanceof Error && err.name === "AbortError")) {
        setStreamError(reportClientError("NOR-301", err));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      setStreamingMode(null);
      setStreamingTargetId(null);
      setStreamContent("");
    }
  };

  const handleSend = async () => {
    if (streaming || inputText.length === 0) return;
    if (isAtDailyLimit) {
      setQuotaNotice({
        code: "DAILY_LIMIT",
        message: `Daily message limit reached (${resolvedTier.dailyLimit}/${resolvedTier.dailyLimit}). Upgrade your plan for more daily messages.`,
      });
      return;
    }

    const trimmed = inputText.trim();
    setInputText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "32px";
    }

    if (!trimmed) {
      isNearBottomRef.current = true;
      await handleContinue();
      return;
    }

    const nextOrder =
      messages.length > 0
        ? Math.max(...messages.map((m) => m.orderIndex)) + 1
        : 0;
    const userMsgId = generateDocId();
    const now = Date.now();
    const optimisticMsg: ChatMessage = {
      id: userMsgId,
      role: "USER",
      swipes: [trimmed],
      activeSwipeIndex: 0,
      orderIndex: nextOrder,
      createdAt: now,
      updatedAt: now,
    };

    seenMsgIdsRef.current.add(userMsgId);
    setFreshUserMsgIds((prev) => new Set(prev).add(userMsgId));
    setMessages((prev) => [...prev, optimisticMsg]);

    isNearBottomRef.current = true;
    scrollToBottom(true);

    void appendMessage(uid, chat.id, {
      id: userMsgId,
      role: "USER",
      content: trimmed,
      orderIndex: nextOrder,
      timestamp: now,
    }).catch((err) => setStreamError(reportClientError("NOR-202", err)));

    const nextHistory = [
      ...contextMessages,
      { role: "USER" as const, content: trimmed, orderIndex: nextOrder },
    ];

    await runCompletion({
      historyMessages: nextHistory,
      mode: "new",
      nextOrderIndex: nextOrder + 1,
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleRecreateAt = async (msg: ChatMessage, index: number) => {
    if (streaming || index !== messages.length - 1) return;
    const prior = messages
      .slice(0, index)
      .filter((m) => m.orderIndex > summaryCutoffOrder)
      .map((m) => ({
        role: m.role,
        content: m.swipes[m.activeSwipeIndex] ?? "",
        orderIndex: m.orderIndex,
      }));
    await runCompletion({
      historyMessages: prior,
      mode: "regenerate",
      targetMessage: msg,
    });
  };

  const handleContinue = async () => {
    if (streaming) return;
    const last = messages[messages.length - 1];
    const all = contextMessages;
    if (last && last.role === "ASSISTANT") {
      await runCompletion({
        historyMessages: all,
        mode: "continue",
        targetMessage: last,
      });
    } else {
      await runCompletion({
        historyMessages: all,
        mode: "new",
        nextOrderIndex: last ? last.orderIndex + 1 : 0,
      });
    }
  };

  const handleSwipe = (msg: ChatMessage, delta: number) => {
    if (streaming || msg.swipes.length <= 1) return;
    setSwipeDirByMsg((prev) => ({
      ...prev,
      [msg.id]: delta > 0 ? "left" : "right",
    }));
    const nextIdx =
      (msg.activeSwipeIndex + delta + msg.swipes.length) % msg.swipes.length;
    const now = Date.now();
    const isLast = messages[messages.length - 1]?.id === msg.id;
    const preview = isLast ? msg.swipes[nextIdx] : undefined;
    const targetChatId = chat.id;
    const msgId = msg.id;
    const swipeCount = msg.swipes.length;

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, activeSwipeIndex: nextIdx, updatedAt: now } : m
      )
    );

    const existing = swipeSaveTimersRef.current.get(msgId);
    if (existing) {
      clearTimeout(existing.timer);
    }

    const flush = () => {
      swipeSaveTimersRef.current.delete(msgId);
      void updateMessageActiveSwipe(
        uid,
        targetChatId,
        msgId,
        nextIdx,
        swipeCount,
        preview,
        now
      ).catch((err) => setStreamError(reportClientError("NOR-202", err)));
    };

    const timer = setTimeout(flush, 350);
    swipeSaveTimersRef.current.set(msgId, { timer, flush });
  };

  const handleSaveEdit = async (
    msg: ChatMessage,
    index: number,
    regenerateAfter = false
  ) => {
    const clean = editingMsgText.trim();
    if (!clean) return;
    memorySyncAbortRef.current?.abort();
    const prevSwipes = msg.swipes;
    const prevUpdatedAt = msg.updatedAt;
    const nextSwipes = [...msg.swipes];
    nextSwipes[msg.activeSwipeIndex] = clean;
    const now = Date.now();
    const isLast = messages[messages.length - 1]?.id === msg.id;

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id ? { ...m, swipes: nextSwipes, updatedAt: now } : m
      )
    );
    setEditingMsgId(null);

    void updateMessageSwipes(
      uid,
      chat.id,
      msg.id,
      nextSwipes,
      msg.activeSwipeIndex,
      isLast ? clean : undefined,
      now
    ).catch((err) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, swipes: prevSwipes, updatedAt: prevUpdatedAt }
            : m
        )
      );
      setStreamError(reportClientError("NOR-202", err));
    });

    if (regenerateAfter && msg.role === "USER" && !streaming) {
      const historyUpToEdited = [
        ...messages
          .slice(0, index)
          .filter((m) => m.orderIndex > summaryCutoffOrder)
          .map((m) => ({
            role: m.role,
            content: m.swipes[m.activeSwipeIndex] ?? "",
            orderIndex: m.orderIndex,
          })),
        { role: "USER" as const, content: clean, orderIndex: msg.orderIndex },
      ];
      const nextMsg = messages[index + 1];
      if (nextMsg && nextMsg.role === "ASSISTANT") {
        await runCompletion({
          historyMessages: historyUpToEdited,
          mode: "regenerate",
          targetMessage: nextMsg,
        });
      } else {
        await runCompletion({
          historyMessages: historyUpToEdited,
          mode: "new",
          nextOrderIndex: msg.orderIndex + 1,
        });
      }
    }
  };

  const handleInspireMessage = async (
    msg: ChatMessage,
    index: number,
    regenerateAfter = false
  ) => {
    const direction = inspireText.trim();
    if (!direction || streaming || inspiringUser) return;

    const prior = messages
      .slice(0, index)
      .filter((m) => m.orderIndex > summaryCutoffOrder)
      .map((m) => ({
        role: m.role,
        content: m.swipes[m.activeSwipeIndex] ?? "",
        orderIndex: m.orderIndex,
      }));

    if (msg.role === "ASSISTANT") {
      setEditingMsgId(null);
      setInspireText("");
      await runCompletion({
        historyMessages: prior,
        mode: "regenerate",
        targetMessage: msg,
        inspireDirective: { targetRole: "ASSISTANT", direction },
      });
      return;
    }

    setInspiringUser(true);
    setStreamError(null);
    setQuotaNotice(null);
    try {
      const { messages: openAiMessages } = buildPromptMessages({
        writingStyle:
          !tierLimits.allowCustomSystemPrompt && settings?.writingStyle === "CUSTOM"
            ? "GROUNDED_MODERN"
            : (settings?.writingStyle ?? "GROUNDED_MODERN"),
        styleOverride:
          !tierLimits.allowCustomSystemPrompt && chat.styleOverride === "CUSTOM"
            ? "GROUNDED_MODERN"
            : chat.styleOverride,
        customSystemPrompt: tierLimits.allowCustomSystemPrompt
          ? (settings?.customSystemPrompt ?? "")
          : "",
        character: activeCardData,
        persona: activePersona,
        memorySummary: tierLimits.allowMemory ? chat.memorySummary : "",
        pinnedMemories: tierLimits.allowMemory ? pinnedMemories.map((m) => m.text) : [],
        authorsNote: tierLimits.allowMemory ? chat.authorsNote : "",
        messages: prior,
        samplers: effectiveSamplers,
        inspireDirective: { targetRole: "USER", direction },
      });

      const res = await fetchWithAppwriteAuth("/api/llm/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: openAiMessages,
          samplers: effectiveSamplers,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (errBody?.tierSnapshot) {
          onTierSnapshotUpdate(errBody.tierSnapshot as UserTierSnapshot);
        }
        if (
          res.status === 429 &&
          (errBody?.code === "DAILY_LIMIT" ||
            errBody?.code === "FAIR_USE_LIMIT" ||
            errBody?.code === "RATE_LIMIT")
        ) {
          setQuotaNotice({
            code: errBody.code,
            message: errBody.error || "Message limit reached.",
          });
          return;
        }
        throw new Error(errBody?.error || `LLM server returned ${res.status}`);
      }
      onApplyQuotaHeaders(res.headers);
      const result = await consumeChatSSE(res, () => {});
      const clean = result.content.trim();
      if (!clean) {
        throw new Error("Model returned an empty inspired message");
      }

      const prevSwipes = msg.swipes;
      const prevUpdatedAt = msg.updatedAt;
      const nextSwipes = [...msg.swipes];
      nextSwipes[msg.activeSwipeIndex] = clean;
      const now = Date.now();
      const isLast = messages[messages.length - 1]?.id === msg.id;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id ? { ...m, swipes: nextSwipes, updatedAt: now } : m
        )
      );
      setEditingMsgId(null);
      setInspireText("");

      void updateMessageSwipes(
        uid,
        chat.id,
        msg.id,
        nextSwipes,
        msg.activeSwipeIndex,
        isLast ? clean : undefined,
        now
      ).catch((err) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? { ...m, swipes: prevSwipes, updatedAt: prevUpdatedAt }
              : m
          )
        );
        setStreamError(reportClientError("NOR-202", err));
      });

      if (regenerateAfter) {
        const historyUpToEdited = [
          ...prior,
          { role: "USER" as const, content: clean },
        ];
        const nextMsg = messages[index + 1];
        if (nextMsg && nextMsg.role === "ASSISTANT") {
          await runCompletion({
            historyMessages: historyUpToEdited,
            mode: "regenerate",
            targetMessage: nextMsg,
          });
        } else {
          await runCompletion({
            historyMessages: historyUpToEdited,
            mode: "new",
            nextOrderIndex: msg.orderIndex + 1,
          });
        }
      }
    } catch (err) {
      setStreamError(reportClientError("NOR-305", err));
    } finally {
      setInspiringUser(false);
    }
  };

  const handleDeleteSingle = async (msg: ChatMessage) => {
    if (streaming || exitingMsgIds.has(msg.id)) return;
    memorySyncAbortRef.current?.abort();
    setExitingMsgIds((prev) => new Set(prev).add(msg.id));
    await new Promise((r) => setTimeout(r, 190));

    const prevMsgs = messages;
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    setExitingMsgIds((prev) => {
      const next = new Set(prev);
      next.delete(msg.id);
      return next;
    });

    try {
      await deleteSingleMessage(uid, chat.id, prevMsgs, msg.id);
    } catch (err) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const next = [...prev, msg];
        next.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
        return next;
      });
      setStreamError(reportClientError("NOR-202", err));
    }
  };

  const handleForkFrom = async (index: number) => {
    if (streaming || forking) return;
    const targetMsg = messages[index];
    if (!targetMsg) return;
    setForking(true);
    setStreamError(null);
    try {
      const newChatId = await forkChatFromMessage(
        uid,
        chat,
        messages.slice(0, index + 1),
        pinnedMemories,
        targetMsg.orderIndex
      );
      onSelectChat(newChatId);
    } catch (err) {
      setStreamError(reportClientError("NOR-205", err));
    } finally {
      setForking(false);
    }
  };

  const handleRewindFrom = (msg: ChatMessage) => {
    if (streaming) return;
    setRewindTarget(msg);
  };

  const handleConfirmRewind = async () => {
    const target = rewindTarget;
    if (!target || streaming) return;
    setRewindTarget(null);
    memorySyncAbortRef.current?.abort();

    const rewoundText = (target.swipes[target.activeSwipeIndex] ?? "").trim();
    setRewindingFromOrder(target.orderIndex);

    if (rewoundText) {
      setInputText(rewoundText);
      if (composerCatchTimerRef.current) {
        clearTimeout(composerCatchTimerRef.current);
      }
      setComposerCatching(false);
      requestAnimationFrame(() => {
        setComposerCatching(true);
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(rewoundText.length, rewoundText.length);
        }
      });
      composerCatchTimerRef.current = setTimeout(() => {
        setComposerCatching(false);
      }, 520);
    }

    await new Promise((r) => setTimeout(r, 220));
    const prevMsgs = messages;
    setMessages((prev) => prev.filter((m) => m.orderIndex < target.orderIndex));
    setRewindingFromOrder(null);

    try {
      await deleteMessagesFromOrder(uid, chat.id, prevMsgs, target.orderIndex);
    } catch (err) {
      setMessages(prevMsgs);
      setStreamError(reportClientError("NOR-202", err));
      return;
    }

    const rewindMemoryPatch: { liveState: string; summaryUpToOrder?: number } = {
      liveState: "",
    };
    if (summaryCutoffOrder >= target.orderIndex) {
      rewindMemoryPatch.summaryUpToOrder = -1;
    }
    await updateChatMemory(uid, chat.id, rewindMemoryPatch);
    const remaining = prevMsgs
      .filter((m) => m.orderIndex < target.orderIndex)
      .map((m) => ({
        role: m.role,
        content: m.swipes[m.activeSwipeIndex] ?? "",
      }))
      .filter((m) => m.content.trim().length > 0);
    if (tierLimits.allowMemory && autoMemory && remaining.length >= 2) {
      void syncMemoryAndState(remaining, { manual: false, allowPinned: false });
    }
  };

  const userName = activePersona?.name || "User";
  const charName = activeCardData.name;
  const knownSpeakerNames = parseLiveMindState(chat.liveState).characters.map(
    (c) => c.name
  );
  const mergedSideAvatars = {
    ...(activeCardData.sideCharacterAvatars ?? {}),
    ...(chat.sideCharacterAvatars ?? {}),
  };

  const runAutoSummaryIfNeeded = async (
    activeWindow: Array<{
      role: "USER" | "ASSISTANT";
      content: string;
      orderIndex?: number;
    }>
  ) => {
    if (
      !tierLimits.allowMemory ||
      !autoSummary ||
      autoSummarizing ||
      activeWindow.length < KEEP_RECENT_AFTER_SUMMARY + 2
    ) {
      return;
    }

    const { breakdown } = buildPromptMessages({
      writingStyle: settings?.writingStyle ?? "GROUNDED_MODERN",
      styleOverride: chat.styleOverride,
      customSystemPrompt: settings?.customSystemPrompt ?? "",
      character: activeCardData,
      persona: activePersona,
      memorySummary: chat.memorySummary,
      pinnedMemories: pinnedMemories.map((m) => m.text),
      liveState: chat.liveState,
      authorsNote: chat.authorsNote,
      messages: activeWindow,
      samplers: effectiveSamplers,
      replyLength: effectiveReplyLength,
    });

    const usableBudget = Math.max(
      1,
      effectiveSamplers.contextLimit - breakdown.reserveTokens
    );
    const usageRatio = breakdown.totalTokens / usableBudget;
    if (usageRatio < 0.9) return;

    const olderSlice = activeWindow
      .slice(0, -KEEP_RECENT_AFTER_SUMMARY)
      .filter((m) => m.content.trim().length > 0);
    if (olderSlice.length < 2) return;

    const lastCompactedOrder = olderSlice[olderSlice.length - 1].orderIndex;
    if (typeof lastCompactedOrder !== "number") return;

    setAutoSummarizing(true);
    try {
      const res = await fetchWithAppwriteAuth("/api/llm/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          existingSummary: chat.memorySummary,
          characterName: charName,
          userName,
          pinnedMemories: pinnedMemories.map((m) => m.text),
          liveState: parseLiveMindState(chat.liveState),
          messages: olderSlice.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      if (res.ok && typeof data?.summary === "string" && data.summary.trim()) {
        lastAutoSummaryMsgCountRef.current = activeWindow.length;
        await updateChatMemory(uid, chat.id, {
          memorySummary: data.summary.trim(),
          summaryUpToOrder: lastCompactedOrder,
        });
      }
    } catch {
      // Non-blocking background summarization
    } finally {
      setAutoSummarizing(false);
    }
  };

  const syncMemoryAndState = async (
    allMsgs: Array<{ role: "USER" | "ASSISTANT"; content: string }>,
    opts?: { manual?: boolean; allowPinned?: boolean }
  ) => {
    if (!tierLimits.allowMemory || allMsgs.length === 0) return;
    memorySyncAbortRef.current?.abort();
    const controller = new AbortController();
    memorySyncAbortRef.current = controller;
    const targetChatId = chat.id;

    setScanningMemory(true);
    try {
      const knownProfile = [
        activeCardData.personality
          ? `Character (${charName}) personality: ${activeCardData.personality.slice(0, 350)}`
          : "",
        activeCardData.backstory
          ? `Character (${charName}) backstory: ${activeCardData.backstory.slice(0, 350)}`
          : "",
        activeCardData.scenario
          ? `Starting scenario: ${activeCardData.scenario.slice(0, 350)}`
          : "",
        activePersona?.description
          ? `User (${userName}) persona: ${activePersona.description.slice(0, 350)}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      const res = await fetchWithAppwriteAuth("/api/llm/sync-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: allMsgs.slice(opts?.manual ? -12 : -10),
          characterName: charName,
          userName,
          knownProfile,
          memorySummary: chat.memorySummary,
          existingMemories: pinnedMemories.map((m) => ({
            id: m.id,
            text: m.text,
            source: m.source,
          })),
          currentLiveState: parseLiveMindState(chat.liveState),
          allowPinnedMutations: opts?.allowPinned ?? true,
        }),
        signal: controller.signal,
      });

      if (!res.ok || activeChatIdRef.current !== targetChatId) return;
      const data = await res.json();
      if (activeChatIdRef.current !== targetChatId) return;

      const currentSerializedLive = serializeLiveMindState(
        parseLiveMindState(chat.liveState)
      );
      const nextSerializedLive = data?.liveState
        ? serializeLiveMindState(data.liveState)
        : undefined;
      const liveStateChanged =
        nextSerializedLive !== undefined &&
        nextSerializedLive !== currentSerializedLive;

      const pinnedAdd: string[] = Array.isArray(data?.pinnedAdd)
        ? data.pinnedAdd
        : [];
      const pinnedReplace: Array<{ id: string; text: string }> = Array.isArray(
        data?.pinnedReplace
      )
        ? data.pinnedReplace
        : [];

      if (
        !liveStateChanged &&
        pinnedAdd.length === 0 &&
        pinnedReplace.length === 0
      ) {
        return;
      }

      await applyMemorySyncBatch(
        uid,
        targetChatId,
        {
          liveState: liveStateChanged ? nextSerializedLive : undefined,
          pinnedAdd,
          pinnedReplace,
          existingMemories: pinnedMemories,
        }
      );
    } catch {
      // Non-blocking or aborted background sync
    } finally {
      if (memorySyncAbortRef.current === controller) {
        memorySyncAbortRef.current = null;
        setScanningMemory(false);
      }
    }
  };

  const handleUpdateLiveState = async (next: LiveMindState) => {
    await updateChatMemory(uid, chat.id, {
      liveState: serializeLiveMindState(next),
    });
  };

  return (
    <div className="flex-1 flex min-w-0 h-full overflow-hidden bg-black">
      {/* Main Manuscript Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-black">
        {/* Floating Frosted iOS Header */}
        <div className="relative z-30 mx-2.5 mt-2.5 sm:mx-4 px-3.5 sm:px-4 h-14 rounded-[20px] border border-white/[0.09] ios-glass-bar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AvatarBadge character={activeCardData} size="sm" />
            <div ref={sessionMenuRef} className="relative min-w-0">
              {editingTitle ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setEditingTitle(false);
                    if (titleDraft.trim() && titleDraft.trim() !== chat.title) {
                      if (headerRenameTimerRef.current) {
                        clearTimeout(headerRenameTimerRef.current);
                      }
                      setJustRenamedTitle(true);
                      headerRenameTimerRef.current = setTimeout(() => {
                        setJustRenamedTitle(false);
                      }, 780);
                      await updateChatMetadata(uid, chat.id, {
                        title: titleDraft.trim(),
                      });
                    }
                  }}
                  className="ios-scale-in"
                >
                  <input
                    autoFocus
                    aria-label="Chat title"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={() => setEditingTitle(false)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setEditingTitle(false);
                    }}
                    className="h-8 rounded-[10px] border border-[#0A84FF] bg-[#1C1C1E] px-2.5 text-[14px] font-medium text-white focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setSessionMenuOpen((v) => !v)}
                  aria-haspopup="dialog"
                  aria-expanded={sessionMenuOpen}
                  className="ios-press h-8 px-2 rounded-full hover:bg-white/[0.07] flex items-center gap-1.5 min-w-0"
                  title="Manage or switch sessions"
                >
                  <span
                    key={`${chat.id}-${chat.title}`}
                    className={`text-[14.5px] font-semibold tracking-[-0.018em] text-white truncate ${
                      justRenamedTitle ? "ios-title-swap" : ""
                    }`}
                  >
                    {chat.title}
                  </span>
                  {justRenamedTitle && (
                    <span
                      className="ios-check-pop w-4 h-4 rounded-full bg-[#30D158]/20 text-[#30D158] flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
                    </span>
                  )}
                  <span className="hidden sm:inline text-[12px] text-[#8E8E93] truncate">
                    · {charName}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#8E8E93] transition-transform duration-150 shrink-0 ${
                      sessionMenuOpen ? "rotate-180" : ""
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              )}

              {sessionMenuOpen && (
                <div
                  role="dialog"
                  aria-label="Chat session switcher"
                  className="ios-popover-in ios-glass-popover origin-top-left absolute left-0 top-full mt-2 z-50 w-[300px] max-w-[calc(100vw-2rem)] rounded-[22px] border border-white/[0.11] overflow-hidden"
                >
                  <div className="p-2 border-b border-[#38383A]/60 space-y-0.5">
                    {character && (
                      <button
                        type="button"
                        onClick={() => {
                          setSessionMenuOpen(false);
                          void onNewChatForCharacter(character);
                        }}
                        className="w-full rounded-[11px] px-3 py-2 hover:bg-[#0A84FF]/15 text-[13px] font-semibold text-[#0A84FF] flex items-center gap-2 transition-colors text-left"
                      >
                        <Plus className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span className="truncate">New chat with {charName}</span>
                      </button>
                    )}
                    {character && (
                      <button
                        type="button"
                        onClick={() => {
                          setSessionMenuOpen(false);
                          onGoToStudio(character.id);
                        }}
                        className="w-full rounded-[11px] px-3 py-2 hover:bg-white/[0.06] text-[13px] font-medium text-white flex items-center gap-2 transition-colors text-left"
                      >
                        <UserRound className="w-3.5 h-3.5 text-[#AEAEB2] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>Show character</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSessionMenuOpen(false);
                        setTitleDraft(chat.title);
                        setEditingTitle(true);
                      }}
                      className="w-full rounded-[11px] px-3 py-2 hover:bg-white/[0.06] text-[13px] font-medium text-white flex items-center gap-2 transition-colors text-left"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#AEAEB2] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>Rename chat</span>
                    </button>
                    {messages.length > 0 && !streaming && (
                      <button
                        type="button"
                        onClick={() => {
                          setSessionMenuOpen(false);
                          void handleForkFrom(messages.length - 1);
                        }}
                        className="w-full rounded-[11px] px-3 py-2 hover:bg-white/[0.06] text-[13px] font-medium text-white flex items-center gap-2 transition-colors text-left"
                      >
                        <GitFork className="w-3.5 h-3.5 text-[#AEAEB2] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>Duplicate / fork chat</span>
                      </button>
                    )}
                  </div>

                  {characterChats.length > 0 && (
                    <div className="p-2 max-h-60 overflow-y-auto space-y-0.5">
                      <div className="px-2 py-1 text-[11px] font-medium text-[#8E8E93]">
                        Sessions with {charName} ({characterChats.length})
                      </div>
                      {characterChats.map((c) => {
                        const isCurrent = c.id === chat.id;
                        return (
                          <div
                            key={c.id}
                            className={`group rounded-[11px] flex items-center gap-1 pr-1 transition-colors ${
                              isCurrent ? "bg-[#0A84FF]/15" : "hover:bg-[#2C2C2E]/80"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSessionMenuOpen(false);
                                onSelectChat(c.id);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-2 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-medium text-white truncate">
                                  {c.title}
                                </span>
                                {isCurrent && (
                                  <Check className="w-3.5 h-3.5 text-[#0A84FF] shrink-0" strokeWidth={2.25} aria-hidden="true" />
                                )}
                              </div>
                              <div className="text-[11px] text-[#8E8E93] truncate">
                                {c.lastMessagePreview || "No messages yet"}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSessionMenuOpen(false);
                                onDeleteChat(c);
                              }}
                              aria-label={`Delete ${c.title}`}
                              className="p-1.5 rounded-full text-[#AEAEB2] hover:text-[#FF453A] hover:bg-[#FF453A]/15 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-all shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {character && (
              <button
                type="button"
                onClick={() => void onNewChatForCharacter(character)}
                title={`New chat with ${charName}`}
                aria-label={`New chat with ${charName}`}
                className="ios-press hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 text-[#0A84FF] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <PersonaPickerPopover
              personas={personas}
              activePersonaId={settings?.activePersonaId ?? ""}
              onSelectPersona={onSelectPersona}
              onSavePersona={onSavePersona}
              onDeletePersona={onDeletePersona}
              onManageAll={onGoToPersonas}
            />

            <ChatExportPopover
              chatId={chat.id}
              chatTitle={chat.title}
              characterName={charName}
              userName={userName}
              loadedCount={messages.length}
              hasMoreOlder={hasMoreOlder}
              disabled={messages.length === 0 || streaming}
              onResolveAllMessages={resolveAllMessagesForExport}
            />

            <button
              type="button"
              onClick={() => onDeleteChat(chat)}
              className="ios-press h-8 px-3 rounded-full bg-[#FF453A]/12 hover:bg-[#FF453A]/20 text-[12px] font-medium text-[#FF453A] flex items-center gap-1.5"
              title="Delete chat session"
              aria-label="Delete chat session"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Delete</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileInspector((v) => !v);
                } else {
                  setShowInspector((v) => !v);
                }
              }}
              className={`ios-press h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 border ${
                showInspector
                  ? "bg-[#2C2C2E] text-white border-white/[0.14]"
                  : "border-white/[0.1] bg-[#1C1C1E] text-[#8E8E93] hover:text-white"
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">Inspector</span>
              {!tierLoading && Boolean(tierSnapshot) && !tierLimits.allowInspector && (
                <Lock className="w-3 h-3 text-[#8E8E93]" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Manuscript Feed */}
        <div
          ref={feedRef}
          onScroll={() => {
            const el = feedRef.current;
            if (!el) return;
            isNearBottomRef.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 140;
            if (
              el.scrollTop < 160 &&
              hasMoreOlder &&
              !loadingOlderRef.current &&
              messages.length > 0
            ) {
              void loadOlderMessages();
            }
          }}
          style={{ overflowAnchor: "none" }}
          className="flex-1 overflow-y-auto bg-black px-4 sm:px-8 py-6 space-y-4"
        >
          {loadingOlder ? (
            <div className="flex justify-center py-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#1C1C1E]/90 px-3 py-1 text-[11px] font-medium text-[#8E8E93]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Loading earlier messages...
              </span>
            </div>
          ) : hasMoreOlder ? (
            <div className="flex justify-center py-1">
              <button
                type="button"
                onClick={() => void loadOlderMessages()}
                className="ios-press inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#1C1C1E]/80 px-3 py-1 text-[11px] font-medium text-[#8E8E93] hover:text-white hover:border-white/[0.16] transition-colors"
              >
                Load earlier messages
              </button>
            </div>
          ) : null}

          {messages.length === 0 && !streaming && !initialLoadingMsgs && (
            <div className="ios-view-in max-w-[740px] mx-auto py-12 text-center space-y-2">
              <p className="text-sm font-medium text-white text-balance">
                Begin your scene with {charName}
              </p>
              <p className="text-xs text-[#8E8E93] leading-relaxed">
                Send an opening message below, or send a single space (&quot; &quot;) to let {charName} continue.
              </p>
            </div>
          )}

          {messages.map((msg, index) => {
            if (
              streaming &&
              streamingMode === "regenerate" &&
              streamingTargetId === msg.id
            ) {
              return null;
            }
            const isContinuingThis =
              streaming &&
              streamingMode === "continue" &&
              streamingTargetId === msg.id;
            const isUser = msg.role === "USER";
            const rawText = msg.swipes[msg.activeSwipeIndex] ?? "";
            const displayText = substitutePlaceholders(rawText, charName, userName);
            const normalizedText =
              !isUser && shouldNormalizeAsterisks
                ? normalizeRoleplayAsterisks(displayText)
                : displayText;
            const segments = splitIntoChatSegments(normalizedText, isUser, {
              mainCharacterName: charName,
              knownSpeakers: knownSpeakerNames,
            });
            const isEditing = editingMsgId === msg.id;

            const toolbar = (
              <div className="flex items-center gap-0.5 opacity-95 sm:opacity-65 sm:translate-y-0.5 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 transition-all duration-200">
                {!isUser && msg.swipes.length > 1 && (
                  <div className="inline-flex items-center gap-0.5 mr-1.5 px-2 py-0.5 rounded-full border border-white/[0.1] bg-[#1C1C1E] text-[11px] font-mono tabular-nums text-[#C7C7CC]">
                    <button
                      type="button"
                      onClick={() => void handleSwipe(msg, -1)}
                      className="ios-press hover:text-[#409CFF] p-0.5"
                      aria-label="Previous alternative"
                    >
                      <ChevronLeft className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <span>
                      {msg.activeSwipeIndex + 1}/{msg.swipes.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleSwipe(msg, 1)}
                      className="ios-press hover:text-[#409CFF] p-0.5"
                      aria-label="Next alternative"
                    >
                      <ChevronRight className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {!isUser && index === messages.length - 1 && !streaming && (
                  <button
                    type="button"
                    onClick={() => void handleRecreateAt(msg, index)}
                    className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-[#409CFF] hover:bg-white/[0.1]"
                    title="Recreate AI response"
                    aria-label="Recreate AI response"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setEditingMsgId(msg.id);
                    setEditMode("choose");
                    setEditingMsgText(rawText);
                    setInspireText("");
                  }}
                  className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-white hover:bg-white/[0.1]"
                  title="Edit message"
                  aria-label="Edit message"
                >
                  <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>

                {!streaming && (
                  <button
                    type="button"
                    onClick={() => void handleForkFrom(index)}
                    className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-[#409CFF] hover:bg-white/[0.1]"
                    title="Fork new chat from this message"
                    aria-label="Fork chat from this message"
                  >
                    <GitFork className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleDeleteSingle(msg)}
                  className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-[#FF453A] hover:bg-[#FF453A]/15"
                  title="Delete this message"
                  aria-label="Delete this message"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => void handleRewindFrom(msg)}
                  className="ios-press p-1.5 rounded-full text-[#AEAEB2] hover:text-[#FF453A] hover:bg-[#FF453A]/15"
                  title="Rewind (delete this & all following messages)"
                  aria-label="Rewind from this message"
                >
                  <History className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            );

            const isRewindingOut =
              rewindingFromOrder !== null && msg.orderIndex >= rewindingFromOrder;
            const isExiting = exitingMsgIds.has(msg.id);

            if (!isUser && !isEditing) {
              const dedupedCont =
                isContinuingThis && streamContent
                  ? dedupeContinuation(rawText, streamContent)
                  : "";
              const contSegments =
                isContinuingThis && dedupedCont
                  ? splitIntoChatSegments(
                      substitutePlaceholders(dedupedCont, charName, userName),
                      false,
                      {
                        isStreaming: true,
                        mainCharacterName: charName,
                        knownSpeakers: knownSpeakerNames,
                      }
                    )
                  : [];

              return (
                <article
                  key={msg.id}
                  style={
                    isRewindingOut
                      ? {
                          animationDelay: `${Math.min(
                            (msg.orderIndex - rewindingFromOrder) * 28,
                            140
                          )}ms`,
                        }
                      : undefined
                  }
                  className={`group max-w-[740px] mx-auto flex flex-col ${
                    isRewindingOut
                      ? "ios-rewind-out"
                      : isExiting
                      ? "ios-msg-exit"
                      : ""
                  }`}
                >
                  <AssistantMessageFlow
                    segments={segments}
                    continuationSegments={contSegments}
                    showContinueTyping={isContinuingThis && contSegments.length === 0}
                    mainCharacter={activeCardData}
                    charName={charName}
                    sideCharacterAvatars={mergedSideAvatars}
                    toolbar={toolbar}
                    swipeKey={`${msg.id}-s${msg.activeSwipeIndex}`}
                    swipeClassName={
                      swipeDirByMsg[msg.id] === "left"
                        ? "ios-slide-left"
                        : swipeDirByMsg[msg.id] === "right"
                        ? "ios-slide-right"
                        : ""
                    }
                  />
                </article>
              );
            }

            return (
              <article
                key={msg.id}
                style={
                  isRewindingOut
                    ? {
                        animationDelay: `${Math.min(
                          (msg.orderIndex - rewindingFromOrder) * 28,
                          140
                        )}ms`,
                      }
                    : undefined
                }
                className={`group max-w-[740px] mx-auto flex ${
                  isUser ? "justify-end" : "justify-start items-start gap-2.5"
                } ${
                  isRewindingOut
                    ? "ios-rewind-out"
                    : isExiting
                    ? "ios-msg-exit"
                    : isUser && freshUserMsgIds.has(msg.id)
                    ? "ios-bubble-out"
                    : ""
                }`}
              >
                {!isUser && (
                  <div className="pt-5 shrink-0">
                    <AvatarBadge character={activeCardData} size="sm" />
                  </div>
                )}

                <div
                  className={`flex flex-col space-y-1.5 max-w-[85%] sm:max-w-[78%] ${
                    isUser ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`flex items-center gap-3 px-1 ${
                      isUser ? "flex-row-reverse" : "flex-row"
                    }`}
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        "text-[#8E8E93]"
                      }`}
                    >
                      {isUser ? userName : charName}
                    </span>
                    {toolbar}
                  </div>

                  {isEditing ? (
                    editMode === "choose" ? (
                      <div className="ios-popover-in rounded-[18px] bg-[#1C1C1E] border border-white/[0.1] p-2 flex flex-wrap items-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => setEditMode("manual")}
                          className="ios-press h-9 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[13px] font-medium text-white flex items-center gap-1.5"
                        >
                          <PenLine className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Write yourself</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditMode("inspire")}
                          className="ios-press h-9 px-3.5 rounded-full bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 text-[13px] font-semibold text-[#0A84FF] flex items-center gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Inspire</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          aria-label="Cancel edit"
                          className="p-1.5 rounded-full text-[#AEAEB2] hover:text-white hover:bg-white/[0.08] transition-colors"
                        >
                          <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <div className="ios-view-in w-full min-w-[280px] sm:min-w-[420px] rounded-[18px] bg-[#1C1C1E] border border-white/[0.1] p-3 space-y-3 mt-1">
                        <div className="flex items-center justify-between gap-2">
                          <IosSegmentedControl
                            ariaLabel="Edit mode"
                            size="sm"
                            value={editMode === "inspire" ? "inspire" : "manual"}
                            onChange={setEditMode}
                            options={[
                              { value: "manual", label: "Write yourself" },
                              { value: "inspire", label: "Inspire" },
                            ]}
                            className="flex-1 max-w-[240px]"
                          />

                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            aria-label="Cancel edit"
                            className="p-1.5 rounded-full text-[#AEAEB2] hover:text-white hover:bg-white/[0.08] transition-colors"
                          >
                            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>

                        {editMode === "manual" ? (
                          <>
                            <textarea
                              aria-label="Edit message content"
                              rows={4}
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              className="w-full rounded-[14px] bg-[#2C2C2E] p-3 text-[14px] text-white leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                            />
                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="h-8 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-white transition-colors"
                              >
                                Cancel
                              </button>
                              {isUser ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveEdit(msg, index, false)}
                                    className="h-8 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-white transition-colors"
                                  >
                                    Save only
                                  </button>
                                  <button
                                    type="button"
                                    disabled={streaming}
                                    onClick={() => void handleSaveEdit(msg, index, true)}
                                    className="ios-press h-8 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12px] font-semibold disabled:opacity-50"
                                  >
                                    Save &amp; Regenerate
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEdit(msg, index, false)}
                                  className="ios-press h-8 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12px] font-semibold"
                                >
                                  Save
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <textarea
                              aria-label="Inspire rewrite direction"
                              autoFocus
                              rows={3}
                              value={inspireText}
                              onChange={(e) => setInspireText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleInspireMessage(msg, index, isUser);
                                }
                              }}
                              placeholder={
                                isUser
                                  ? `Describe what ${userName}'s message should be like…`
                                  : `Describe what ${charName}'s reply should be like (mood, action, what they say)…`
                              }
                              className="w-full rounded-[14px] bg-[#2C2C2E] p-3 text-[14px] text-white placeholder:text-[#8E8E93] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
                            />
                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                disabled={inspiringUser}
                                onClick={() => setEditingMsgId(null)}
                                className="h-8 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-white transition-colors disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              {isUser ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={!inspireText.trim() || streaming || inspiringUser}
                                    onClick={() => void handleInspireMessage(msg, index, false)}
                                    className="ios-press h-8 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-[12px] font-medium text-white flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    {inspiringUser && (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                                    )}
                                    <span>Inspire only</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!inspireText.trim() || streaming || inspiringUser}
                                    onClick={() => void handleInspireMessage(msg, index, true)}
                                    className="ios-press h-8 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    {inspiringUser ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                                    ) : (
                                      <Sparkles className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                                    )}
                                    <span>Inspire &amp; Regenerate</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!inspireText.trim() || streaming}
                                  onClick={() => void handleInspireMessage(msg, index, false)}
                                  className="ios-press h-8 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                                >
                                  <Sparkles className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                                  <span>Inspire</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )
                  ) : (
                    <div
                      key={`${msg.id}-s${msg.activeSwipeIndex}`}
                      className={`flex flex-col space-y-1.5 ${
                        isUser ? "items-end" : "items-start"
                      } ${
                        swipeDirByMsg[msg.id] === "left"
                          ? "ios-slide-left"
                          : swipeDirByMsg[msg.id] === "right"
                          ? "ios-slide-right"
                          : ""
                      }`}
                    >
                      <ChatMessageSegments
                        segments={segments}
                        isUser={isUser}
                      />
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          {(() => {
            if (streamingMode === "continue" && Boolean(streamingTargetId)) {
              return false;
            }
            const lastMsg = messages[messages.length - 1];
            const alreadyCommitted =
              Boolean(streamContent.trim()) &&
              lastMsg?.role === "ASSISTANT" &&
              (lastMsg.swipes[lastMsg.activeSwipeIndex] ?? "").trim() ===
                streamContent.trim();
            return streaming && !alreadyCommitted;
          })() && (
            <article className="ios-bubble-in max-w-[740px] mx-auto flex flex-col">
              <AssistantMessageFlow
                segments={
                  streamContent
                    ? splitIntoChatSegments(
                        substitutePlaceholders(streamContent, charName, userName),
                        false,
                        {
                          isStreaming: true,
                          mainCharacterName: charName,
                          knownSpeakers: knownSpeakerNames,
                        }
                      )
                    : []
                }
                animateAll
                showInitialTyping={!streamContent || splitIntoChatSegments(
                  substitutePlaceholders(streamContent, charName, userName),
                  false,
                  {
                    isStreaming: true,
                    mainCharacterName: charName,
                    knownSpeakers: knownSpeakerNames,
                  }
                ).length === 0}
                mainCharacter={activeCardData}
                charName={charName}
                sideCharacterAvatars={mergedSideAvatars}
              />
            </article>
          )}
        </div>

        {/* iOS Messages Floating Composer */}
        <div className="px-4 sm:px-8 pb-4 pt-3 bg-gradient-to-t from-black via-black/95 to-transparent">
          <div className="max-w-[740px] mx-auto space-y-2">
            <div aria-live="polite" className="space-y-1.5">
              {(quotaNotice || isAtDailyLimit) && (
                <div
                  className={`ios-toast-in rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-3 border ${
                    (quotaNotice?.code ?? "DAILY_LIMIT") === "DAILY_LIMIT"
                      ? "bg-[#FF9F0A]/12 border-[#FF9F0A]/30 text-[#FFD60A]"
                      : "bg-[#2C2C2E]/90 border-white/[0.1] text-[#EBEBF5]"
                  }`}
                >
                  <span className="text-[12.5px] leading-snug">
                    {quotaNotice?.message ||
                      `Daily message limit reached (${resolvedTier.dailyLimit}/${resolvedTier.dailyLimit}). Upgrade your plan for more daily messages.`}
                  </span>
                  {(quotaNotice?.code ?? "DAILY_LIMIT") === "DAILY_LIMIT" && (
                    <button
                      type="button"
                      onClick={onOpenUpgradeModal}
                      className="ios-press h-8 px-3 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[12px] font-semibold shrink-0"
                    >
                      Upgrade
                    </button>
                  )}
                </div>
              )}

              {streamError && (
                <div className="ios-toast-in rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/12 px-3 py-2 text-xs text-[#FF6961]">
                  <ErrorNoticeText message={streamError} />
                </div>
              )}
            </div>

            <div
              className={`flex items-end gap-2 rounded-[24px] border border-white/[0.11] ios-composer-glass pl-4 pr-1.5 py-1.5 ${
                composerCatching ? "ios-composer-catch" : ""
              }`}
            >
              <textarea
                ref={textareaRef}
                autoFocus
                rows={1}
                aria-label={`Message ${charName}`}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={`Message ${charName}`}
                className={`flex-1 min-w-0 block m-0 h-[32px] min-h-[32px] max-h-36 bg-transparent py-[5px] text-[15px] leading-[22px] text-white placeholder:text-[#8E8E93] resize-none overflow-y-auto focus:outline-none ${
                  composerCatching ? "ios-input-text-in" : ""
                }`}
              />

              {streaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop generation"
                  className="ios-press w-8 h-8 rounded-full bg-[#FF453A] hover:bg-[#FF6961] text-white flex items-center justify-center shrink-0"
                >
                  <Square className="ios-scale-in w-3.5 h-3.5 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={inputText.length === 0 || isAtDailyLimit}
                  aria-label="Send message"
                  className="ios-press w-8 h-8 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] disabled:bg-[#2C2C2E] disabled:text-[#636366] text-white flex items-center justify-center shrink-0"
                >
                  <ArrowUp className="ios-scale-in w-4 h-4" strokeWidth={2.25} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Desktop Inspector (synchronized width + slide so chat reflows smoothly) */}
      <div
        aria-hidden={!showInspector}
        inert={!showInspector ? true : undefined}
        className={`ios-inspector-slot hidden lg:flex h-full shrink-0 overflow-hidden ${
          showInspector
            ? "w-[350px] p-2.5 pl-0 opacity-100"
            : "w-0 p-0 opacity-0 pointer-events-none"
        }`}
      >
        <div
          className={`ios-inspector-slide w-[340px] h-full shrink-0 ${
            showInspector ? "translate-x-0" : "translate-x-[28px]"
          }`}
        >
          <InspectorPanel
            chat={chat}
            messages={messages}
            pinnedMemories={pinnedMemories}
            autoMemory={autoMemory}
            autoSummary={autoSummary}
            scanningMemory={scanningMemory}
            autoSummarizing={autoSummarizing}
            characterName={charName}
            persona={activePersona}
            settings={settings}
            activePreset={activePreset}
            effectiveSamplers={effectiveSamplers}
            replyLength={effectiveReplyLength}
            onChangeReplyLength={handleChangeReplyLength}
            contextBreakdown={promptAssembly.breakdown}
            onToggleAutoMemory={setAutoMemory}
            onToggleAutoSummary={setAutoSummary}
            onAddPinnedMemory={async (text) => {
              if (
                tierLimits.maxPinnedMemories !== null &&
                pinnedMemories.length >= tierLimits.maxPinnedMemories
              ) {
                onOpenUpgradeModal();
                return;
              }
              await addChatMemory(uid, chat.id, text, "USER");
            }}
            onDeletePinnedMemory={(id) => deleteChatMemory(uid, chat.id, id)}
            onScanMemoriesNow={() =>
              syncMemoryAndState(
                messages.map((m) => ({
                  role: m.role,
                  content: m.swipes[m.activeSwipeIndex] ?? "",
                })),
                { manual: true, allowPinned: true }
              )
            }
            onUpdateLiveState={handleUpdateLiveState}
            onUpdateChatMemory={(patch) => updateChatMemory(uid, chat.id, patch)}
            onUpdateChatOverrides={(patch: Partial<{
              styleOverride: StyleOverride;
              useSamplerOverride: boolean;
              temperatureOverride: number;
              topPOverride: number;
              minPOverride: number;
              repetitionPenaltyOverride: number;
              maxTokensOverride: number;
            }>) => updateChatOverrides(uid, chat.id, patch)}
            onUpdateGlobalSettings={onUpdateGlobalSettings}
            onUpdatePresetSamplers={onUpdatePresetSamplers}
            tierSnapshot={tierSnapshot}
            tierLoading={tierLoading}
            onOpenUpgradeModal={onOpenUpgradeModal}
          />
        </div>
      </div>

      {/* Mobile Inspector Drawer */}
      {mobileInspectorMounted && (
        <div
          className={`fixed inset-0 z-50 lg:hidden bg-black/60 backdrop-blur-sm flex justify-end ${
            mobileInspectorClosing
              ? "ios-backdrop-out pointer-events-none"
              : "ios-backdrop-in"
          }`}
          onClick={() => setMobileInspector(false)}
        >
          <div
            className={`w-full max-w-sm h-full rounded-l-[22px] overflow-hidden border-l border-white/[0.08] ${
              mobileInspectorClosing
                ? "ios-drawer-right-out"
                : "ios-drawer-right"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <InspectorPanel
              chat={chat}
              messages={messages}
              pinnedMemories={pinnedMemories}
              autoMemory={autoMemory}
              autoSummary={autoSummary}
              scanningMemory={scanningMemory}
              autoSummarizing={autoSummarizing}
              characterName={charName}
              persona={activePersona}
              settings={settings}
              activePreset={activePreset}
              effectiveSamplers={effectiveSamplers}
              replyLength={effectiveReplyLength}
              onChangeReplyLength={handleChangeReplyLength}
              contextBreakdown={promptAssembly.breakdown}
              onToggleAutoMemory={setAutoMemory}
              onToggleAutoSummary={setAutoSummary}
              onAddPinnedMemory={async (text) => {
                if (
                  tierLimits.maxPinnedMemories !== null &&
                  pinnedMemories.length >= tierLimits.maxPinnedMemories
                ) {
                  onOpenUpgradeModal();
                  return;
                }
                await addChatMemory(uid, chat.id, text, "USER");
              }}
              onDeletePinnedMemory={(id) => deleteChatMemory(uid, chat.id, id)}
              onScanMemoriesNow={() =>
                syncMemoryAndState(
                  messages.map((m) => ({
                    role: m.role,
                    content: m.swipes[m.activeSwipeIndex] ?? "",
                  })),
                  { manual: true, allowPinned: true }
                )
              }
              onUpdateLiveState={handleUpdateLiveState}
              onUpdateChatMemory={(patch) => updateChatMemory(uid, chat.id, patch)}
              onUpdateChatOverrides={(patch) =>
                updateChatOverrides(uid, chat.id, patch)
              }
              onUpdateGlobalSettings={onUpdateGlobalSettings}
              onUpdatePresetSamplers={onUpdatePresetSamplers}
              onCloseMobile={() => setMobileInspector(false)}
              tierSnapshot={tierSnapshot}
              tierLoading={tierLoading}
              onOpenUpgradeModal={onOpenUpgradeModal}
            />
          </div>
        </div>
      )}

      {/* iOS Rewind Confirmation Alert */}
      {rewindTarget && (
        <div
          className="ios-backdrop-in fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRewindTarget(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="rewind-alert-title"
            className="ios-alert-in w-full max-w-[300px] rounded-[18px] bg-[#2C2C2E]/95 backdrop-blur-2xl border border-white/[0.1] overflow-hidden text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4 space-y-2">
              <h3
                id="rewind-alert-title"
                className="text-[16px] font-semibold text-white"
              >
                Rewind to here?
              </h3>
              <p className="text-[12.5px] text-[#AEAEB2] leading-relaxed">
                Removes this message and everything after it, and moves its text back into your input box.
              </p>
              {(rewindTarget.swipes[rewindTarget.activeSwipeIndex] ?? "").trim() && (
                <p className="rounded-[10px] bg-black/30 px-2.5 py-1.5 text-[11.5px] text-[#EBEBF5] line-clamp-2 italic">
                  &ldquo;{(rewindTarget.swipes[rewindTarget.activeSwipeIndex] ?? "").trim()}&rdquo;
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 border-t border-white/[0.1] divide-x divide-white/[0.1]">
              <button
                type="button"
                onClick={() => setRewindTarget(null)}
                className="ios-press h-11 text-[15px] font-normal text-[#0A84FF] hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRewind()}
                className="ios-press h-11 text-[15px] font-semibold text-[#FF453A] hover:bg-[#FF453A]/10"
              >
                Rewind
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
