"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppUser, fetchWithAppwriteAuth } from "@/lib/appwrite/client";
import {
  BookOpen,
  Check,
  ChevronRight,
  Compass,
  Edit3,
  Loader2,
  Menu,
  MessageSquare,
  MessagesSquare,
  Plus,
  Search,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  ApiPreset,
  CharacterCard,
  CharacterCardInput,
  ChatSession,
  createChatSession,
  createDefaultPreset,
  deleteCharacterCard,
  deleteChatSessions,
  deletePersona,
  migrateUserCharactersToGlobal,
  saveCharacterCard,
  savePersona,
  subscribeCharacters,
  subscribeChats,
  subscribePersonas,
  subscribePresets,
  subscribeUserSettings,
  updateChatMetadata,
  updatePresetSamplers,
  upsertUserSettings,
  UserPersona,
  UserSettings,
} from "@/lib/appwrite/schema";
import { reportClientError } from "@/lib/errors";
import { ErrorNoticeText } from "@/components/ErrorNoticeText";
import { SamplerSettings, substitutePlaceholders } from "@/lib/llm/config";
import { AccountView } from "@/components/AccountView";
import { IosSegmentedControl } from "@/components/IosSegmentedControl";
import { AvatarBadge, getAppleMonogramGradient } from "@/components/AvatarBadge";
import { ChatsView } from "@/components/ChatsView";
import { ChatView } from "@/components/ChatView";
import { DiscoverView } from "@/components/DiscoverView";
import { PersonasView } from "@/components/PersonasView";
import { StudioView } from "@/components/StudioView";
import { TierUpgradeModal } from "@/components/TierUpgradeModal";
import {
  normalizeTier,
  TIER_POLICIES,
  UserTierSnapshot,
} from "@/lib/tiers/config";

type ActiveTab = "chat" | "chats" | "discover" | "studio" | "personas" | "account";

function formatRelativeTime(ms: number): string {
  if (!ms) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function DashboardShell({ user }: { user: AppUser }) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [presets, setPresets] = useState<ApiPreset[]>([]);
  const [characters, setCharacters] = useState<CharacterCard[]>([]);
  const [personas, setPersonas] = useState<UserPersona[]>([]);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [studioSelectedCharacterId, setStudioSelectedCharacterId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [chatsToDelete, setChatsToDelete] = useState<ChatSession[]>([]);
  const [deletingChat, setDeletingChat] = useState(false);

  const [sidebarSearch, setSidebarSearch] = useState("");
  const [sidebarGroupMode, setSidebarGroupMode] = useState<"recent" | "character">("recent");
  const [quickNewOpen, setQuickNewOpen] = useState(false);
  const [quickNewSearch, setQuickNewSearch] = useState("");
  const [startingSidebarCharId, setStartingSidebarCharId] = useState<string | null>(null);
  const [renamingSidebarChatId, setRenamingSidebarChatId] = useState<string | null>(null);
  const [sidebarTitleDraft, setSidebarTitleDraft] = useState("");
  const [justRenamedChatId, setJustRenamedChatId] = useState<string | null>(null);
  const renameFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (renameFlashTimerRef.current) {
        clearTimeout(renameFlashTimerRef.current);
      }
    };
  }, []);

  const [tierSnapshot, setTierSnapshot] = useState<UserTierSnapshot | null>(null);
  const [tierLoading, setTierLoading] = useState(true);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);

  const refreshTier = useCallback(async () => {
    setTierLoading(true);
    try {
      const res = await fetchWithAppwriteAuth("/api/account/tier", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as UserTierSnapshot;
        setTierSnapshot(data);
      }
    } catch {
      // Keep previous snapshot on transient failure
    } finally {
      setTierLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTier();
  }, [user.uid, refreshTier]);

  const handleApplyQuotaHeaders = useCallback((headers: Headers) => {
    const rawCount = headers.get("X-Norys-Daily-Count");
    const rawRemaining = headers.get("X-Norys-Daily-Remaining");
    const rawTier = headers.get("X-Norys-Tier");
    if (rawCount === null && rawRemaining === null && rawTier === null) return;

    setTierSnapshot((prev) => {
      if (!prev) return prev;
      const nextTier = rawTier ? normalizeTier(rawTier) : prev.tier;
      const policy = TIER_POLICIES[nextTier];
      const parsedCount =
        rawCount !== null && Number.isFinite(Number(rawCount))
          ? Math.max(0, Math.floor(Number(rawCount)))
          : prev.dailyMsgCount;
      const isUnlimited =
        rawRemaining === "unlimited" || policy.showUnlimited;
      const parsedRemaining = isUnlimited
        ? null
        : rawRemaining !== null && Number.isFinite(Number(rawRemaining))
        ? Math.max(0, Math.floor(Number(rawRemaining)))
        : Math.max(0, policy.dailyMessageLimit - parsedCount);

      return {
        ...prev,
        tier: nextTier,
        label: policy.label,
        dailyMsgCount: parsedCount,
        dailyLimit: isUnlimited ? null : policy.dailyMessageLimit,
        remaining: parsedRemaining,
        isUnlimited,
      };
    });
  }, []);

  const handleTierSnapshotUpdate = useCallback((next: UserTierSnapshot) => {
    setTierSnapshot(next);
  }, []);

  const myCharacters = useMemo(
    () => characters.filter((c) => c.ownerId === user.uid),
    [characters, user.uid]
  );

  const publicCharacters = useMemo(
    () => characters.filter((c) => c.isPublic && c.ownerId !== user.uid),
    [characters, user.uid]
  );

  const filteredQuickNewChars = useMemo(() => {
    const q = quickNewSearch.trim().toLowerCase();
    if (!q) return myCharacters;
    return myCharacters.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [myCharacters, quickNewSearch]);

  useEffect(() => {
    if (!quickNewOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !startingSidebarCharId) {
        setQuickNewOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [quickNewOpen, startingSidebarCharId]);

  const initAttemptedRef = useRef(false);

  useEffect(() => {
    const uid = user.uid;
    let settingsLoaded = false;
    let presetsLoaded = false;
    let currentSettings: UserSettings | null = null;
    let currentPresets: ApiPreset[] = [];

    const maybeBootstrapDefaults = async () => {
      if (!settingsLoaded || !presetsLoaded || initAttemptedRef.current) return;
      if (!currentSettings || currentPresets.length === 0) {
        initAttemptedRef.current = true;
        try {
          let presetId = currentPresets[0]?.id ?? "";
          if (!presetId) {
            presetId = await createDefaultPreset(uid);
          }
          if (!currentSettings) {
            await upsertUserSettings(
              uid,
              "default",
              {
                activePresetId: presetId,
                writingStyle: "GROUNDED_MODERN",
                customSystemPrompt: "",
                activePersonaId: "",
                startersSeeded: false,
              },
              true
            );
          }
        } catch (err) {
          setSyncError(reportClientError("NOR-201", err));
        }
      }
    };

    const unsubSettings = subscribeUserSettings(
      uid,
      (s) => {
        settingsLoaded = true;
        currentSettings = s;
        setSettings(s);
        void maybeBootstrapDefaults();
      },
      (err) => setSyncError(reportClientError("NOR-202", err))
    );

    const unsubPresets = subscribePresets(
      uid,
      (list) => {
        presetsLoaded = true;
        currentPresets = list;
        setPresets(list);
        void maybeBootstrapDefaults();
      },
      (err) => setSyncError(reportClientError("NOR-202", err))
    );

    void migrateUserCharactersToGlobal(uid).catch(() => {});

    const unsubChars = subscribeCharacters(
      (list) => setCharacters(list),
      (err) => setSyncError(reportClientError("NOR-202", err))
    );

    const unsubPersonas = subscribePersonas(
      uid,
      (list) => setPersonas(list),
      (err) => setSyncError(reportClientError("NOR-202", err))
    );

    const unsubChats = subscribeChats(
      uid,
      (list) => {
        setChats(list);
        setSelectedChatId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => setSyncError(reportClientError("NOR-202", err))
    );

    return () => {
      unsubSettings();
      unsubPresets();
      unsubChars();
      unsubPersonas();
      unsubChats();
    };
  }, [user.uid]);

  const activePreset = useMemo(() => {
    if (presets.length === 0) return null;
    if (settings?.activePresetId) {
      const match = presets.find((p) => p.id === settings.activePresetId);
      if (match) return match;
    }
    return presets[0];
  }, [presets, settings?.activePresetId]);

  const activePersona = useMemo(() => {
    if (!settings?.activePersonaId) return null;
    return personas.find((p) => p.id === settings.activePersonaId) ?? null;
  }, [personas, settings?.activePersonaId]);

  const activeChat = useMemo(() => {
    if (!selectedChatId) return chats[0] ?? null;
    return chats.find((c) => c.id === selectedChatId) ?? chats[0] ?? null;
  }, [chats, selectedChatId]);

  const activeCharacter = useMemo(() => {
    if (!activeChat) return null;
    return characters.find((c) => c.id === activeChat.characterId) ?? null;
  }, [activeChat, characters]);

  const characterChats = useMemo(() => {
    if (!activeChat) return [];
    return chats.filter((c) => c.characterId === activeChat.characterId);
  }, [activeChat, chats]);

  const handleStartChat = async (
    character: CharacterCard,
    titleOverride?: string
  ) => {
    const userName = activePersona?.name || "User";
    const greeting = character.firstMessage
      ? substitutePlaceholders(character.firstMessage, character.name, userName)
      : "";
    const existingCount = chats.filter((c) => c.characterId === character.id).length;
    const baseTitle = titleOverride?.trim() || character.name;
    const title =
      existingCount === 0
        ? baseTitle
        : `${baseTitle} #${existingCount + 1}`;
    const chatId = await createChatSession(user.uid, character, greeting, title);
    setSelectedChatId(chatId);
    setActiveTab("chat");
    setMobileNavOpen(false);
  };

  const handleUpdateGlobalSettings = async (
    patch: Partial<
      Pick<UserSettings, "writingStyle" | "customSystemPrompt" | "activePersonaId">
    >
  ) => {
    const settingId = settings?.id ?? "default";
    await upsertUserSettings(user.uid, settingId, patch, !settings);
  };

  const handleUpdatePresetSamplers = async (patch: Partial<SamplerSettings>) => {
    if (activePreset) {
      await updatePresetSamplers(user.uid, activePreset.id, patch);
    }
  };

  const handleConfirmDeleteChat = async () => {
    if (chatsToDelete.length === 0 || deletingChat) return;
    setDeletingChat(true);
    try {
      const targetIds = new Set(chatsToDelete.map((c) => c.id));
      await deleteChatSessions(
        user.uid,
        chatsToDelete.map((c) => c.id)
      );
      if (selectedChatId && targetIds.has(selectedChatId)) {
        const remaining = chats.filter((c) => !targetIds.has(c.id));
        setSelectedChatId(remaining[0]?.id ?? null);
      }
      setChatsToDelete([]);
    } catch (err) {
      setSyncError(reportClientError("NOR-205", err));
    } finally {
      setDeletingChat(false);
    }
  };

  const filteredSidebarChats = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.characterName.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [chats, sidebarSearch]);

  const groupedSidebarChats = useMemo(() => {
    const map = new Map<
      string,
      { characterId: string; characterName: string; items: ChatSession[] }
    >();
    for (const c of filteredSidebarChats) {
      const existing = map.get(c.characterId);
      if (existing) {
        existing.items.push(c);
      } else {
        map.set(c.characterId, {
          characterId: c.characterId,
          characterName: c.characterName,
          items: [c],
        });
      }
    }
    return Array.from(map.values());
  }, [filteredSidebarChats]);

  const distinctCharacterCount = useMemo(
    () => new Set(chats.map((c) => c.characterId)).size,
    [chats]
  );

  const handleSaveSidebarRename = async (chatId: string) => {
    const clean = sidebarTitleDraft.trim();
    setRenamingSidebarChatId(null);
    if (!clean) return;
    if (renameFlashTimerRef.current) {
      clearTimeout(renameFlashTimerRef.current);
    }
    setJustRenamedChatId(chatId);
    renameFlashTimerRef.current = setTimeout(() => {
      setJustRenamedChatId((curr) => (curr === chatId ? null : curr));
    }, 780);
    await updateChatMetadata(user.uid, chatId, { title: clean });
  };

  const handleQuickStartFromSidebar = async (char: CharacterCard) => {
    if (startingSidebarCharId) return;
    setStartingSidebarCharId(char.id);
    try {
      await handleStartChat(char);
      setQuickNewOpen(false);
    } finally {
      setStartingSidebarCharId(null);
    }
  };

  const renderSidebarChatRow = (c: ChatSession) => {
    const card = characters.find((ch) => ch.id === c.characterId);
    const selected = activeTab === "chat" && activeChat?.id === c.id;
    const isRenaming = renamingSidebarChatId === c.id;
    const justRenamed = justRenamedChatId === c.id;

    return (
      <div
        key={c.id}
        className={`ios-row-press group relative flex items-stretch overflow-hidden rounded-[12px] transition-colors duration-200 ${
          selected ? "bg-[#2C2C2E]" : "hover:bg-white/[0.06]"
        } ${justRenamed ? "ios-row-flash" : ""}`}
      >
        {isRenaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveSidebarRename(c.id);
            }}
            className="ios-scale-in flex-1 min-w-0 p-2 flex items-center gap-1.5"
          >
            <input
              autoFocus
              aria-label="Rename chat"
              value={sidebarTitleDraft}
              onChange={(e) => setSidebarTitleDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setRenamingSidebarChatId(null);
                }
              }}
              className="flex-1 min-w-0 h-7 rounded-[8px] bg-[#1C1C1E] px-2 text-[13px] text-white focus:outline-none focus:ring-1 focus:ring-[#0A84FF]"
            />
            <button
              type="submit"
              aria-label="Save chat title"
              className="ios-press w-7 h-7 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white flex items-center justify-center shrink-0"
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setRenamingSidebarChatId(null)}
              aria-label="Cancel rename"
              className="ios-press w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[#AEAEB2] hover:text-white flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setSelectedChatId(c.id);
                setActiveTab("chat");
                setMobileNavOpen(false);
              }}
              className={`flex-1 min-w-0 px-2.5 py-2 flex items-center gap-2.5 text-left ${
                justRenamed ? "ios-rename-settle" : ""
              }`}
            >
              <AvatarBadge
                character={
                  card ?? {
                    name: c.characterName,
                    avatarType: "INITIALS",
                    avatarValue: "",
                    avatarColorHex: "#8E8E93",
                  }
                }
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    key={`${c.id}-${c.title}`}
                    className={`text-[13.5px] font-medium text-white truncate ${
                      justRenamed ? "ios-title-swap" : ""
                    }`}
                  >
                    {c.title}
                  </span>
                  {justRenamed ? (
                    <span
                      className="ios-check-pop w-4 h-4 rounded-full bg-[#30D158]/20 text-[#30D158] flex items-center justify-center shrink-0"
                      aria-label="Renamed"
                    >
                      <Check className="w-2.5 h-2.5" strokeWidth={2.75} aria-hidden="true" />
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#8E8E93] tabular-nums shrink-0">
                      {formatRelativeTime(c.updatedAt)}
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[#8E8E93] truncate">
                  {c.lastMessagePreview || c.characterName}
                </div>
              </div>
            </button>
            <div className="shrink-0 overflow-hidden flex items-stretch transition-[width,opacity] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)] w-[76px] opacity-100 sm:w-0 sm:opacity-0 sm:pointer-events-none sm:group-hover:w-[76px] sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-within:w-[76px] sm:focus-within:opacity-100 sm:focus-within:pointer-events-auto">
              <button
                type="button"
                onClick={() => {
                  setRenamingSidebarChatId(c.id);
                  setSidebarTitleDraft(c.title);
                }}
                title="Rename chat"
                aria-label={`Rename chat ${c.title}`}
                className="ios-press w-[38px] shrink-0 bg-[#0A84FF] hover:bg-[#409CFF] text-white flex items-center justify-center"
              >
                <Edit3 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setChatsToDelete([c])}
                title="Delete chat"
                aria-label={`Delete chat ${c.title}`}
                className="ios-press w-[38px] shrink-0 bg-[#FF453A] hover:bg-[#FF6961] text-white flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const accountDisplayName =
    user.displayName ||
    (user.isAnonymous ? "Guest" : user.email?.split("@")[0] || "Account");
  const accountInitials = accountDisplayName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "U";

  const navContent = (
    <aside className="h-full flex flex-col ios-glass-panel w-[264px] shrink-0 rounded-r-[22px] md:rounded-[22px] border border-white/[0.09] overflow-hidden">
      {/* Brand */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between shrink-0">
        <span className="text-[21px] font-bold tracking-[-0.03em] text-white">
          Norys
        </span>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="md:hidden p-1.5 rounded-full text-[#8E8E93] hover:text-white hover:bg-white/[0.08]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Primary" className="px-3 py-2 space-y-1">
        {(
          [
            { id: "chat", label: "Chat", icon: MessageSquare },
            { id: "chats", label: "All chats", icon: MessagesSquare },
            { id: "discover", label: "Discover", icon: Compass },
            { id: "studio", label: "Characters", icon: BookOpen },
            { id: "personas", label: "Personas", icon: UserIcon },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`ios-row-press w-full h-10 px-3 rounded-[11px] text-[14px] font-medium flex items-center gap-3 ${
                active
                  ? "bg-[#0A84FF]/15 text-[#0A84FF]"
                  : "text-[#EBEBF5]/85 hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 ${
                  active ? "text-[#0A84FF]" : "text-[#8E8E93]"
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="mx-3 border-t border-white/[0.06]" aria-hidden="true" />

      {/* Chats Management Section */}
      <div className="flex-1 overflow-y-auto px-3 pt-4 pb-3 space-y-2.5">
        <div className="px-1.5 flex items-center justify-between">
          <span className="text-[13px] font-medium text-[#8E8E93]">
            Chats ({chats.length})
          </span>
          <button
            type="button"
            onClick={() => {
              setQuickNewSearch("");
              setQuickNewOpen(true);
            }}
            className="ios-press h-6 px-2.5 rounded-full bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 text-[#0A84FF] text-[12px] font-semibold flex items-center gap-1"
          >
            <Plus className="w-3 h-3" strokeWidth={2.25} aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        {/* Sidebar Search & Group Switcher */}
        {chats.length > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[#8E8E93] absolute left-2.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Filter sidebar chats"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search chats…"
                className="w-full h-8 rounded-[10px] bg-[#1C1C1E] pl-8 pr-7 text-[12px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
              />
              {sidebarSearch && (
                <button
                  type="button"
                  onClick={() => setSidebarSearch("")}
                  aria-label="Clear chat search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>

            {distinctCharacterCount > 1 && (
              <IosSegmentedControl
                ariaLabel="Chat list grouping"
                size="sm"
                value={sidebarGroupMode}
                onChange={setSidebarGroupMode}
                options={[
                  { value: "recent", label: "Recent" },
                  { value: "character", label: "By character" },
                ]}
              />
            )}
          </div>
        )}

        {chats.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-[#8E8E93] leading-relaxed">
            No chats yet. Click + New above or start one from Characters.
          </p>
        ) : filteredSidebarChats.length === 0 ? (
          <p className="px-2 py-3 text-[12px] text-[#8E8E93] text-center">
            No matching chats
          </p>
        ) : sidebarGroupMode === "character" ? (
          <div className="space-y-3 pt-1">
            {groupedSidebarChats.map((group) => {
              const char = characters.find((ch) => ch.id === group.characterId);
              return (
                <div key={group.characterId} className="space-y-1">
                  <div className="px-2 flex items-center justify-between text-[11px] font-medium text-[#8E8E93]">
                    <span className="truncate">
                      {group.characterName} ({group.items.length})
                    </span>
                    {char && (
                      <button
                        type="button"
                        onClick={() => void handleQuickStartFromSidebar(char)}
                        title={`New chat with ${char.name}`}
                        aria-label={`New chat with ${char.name}`}
                        className="p-0.5 rounded-full text-[#0A84FF] hover:bg-[#0A84FF]/15 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    {group.items.map(renderSidebarChatRow)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1">
            {filteredSidebarChats.map(renderSidebarChatRow)}
          </div>
        )}
      </div>

      {/* Sidebar Tier & Daily Quota Card */}
      <div className="mx-3 border-t border-white/[0.06]" aria-hidden="true" />
      <div className="px-2.5 pt-2.5 pb-1">
        {tierLoading && !tierSnapshot ? (
          <div className="min-h-[44px] rounded-[14px] bg-[#1C1C1E] px-3 py-2.5 flex items-center justify-between animate-pulse">
            <div className="h-3.5 w-16 rounded-full bg-[#2C2C2E]" />
            <div className="h-3.5 w-12 rounded-full bg-[#2C2C2E]" />
          </div>
        ) : (
          (() => {
            const tier = tierSnapshot?.tier ?? "free";
            const label = tierSnapshot?.label ?? "Free";
            const isUnlimited = tierSnapshot?.isUnlimited ?? false;
            const dailyLimit = tierSnapshot?.dailyLimit ?? 35;
            const remaining = tierSnapshot?.remaining ?? dailyLimit;
            const used = tierSnapshot?.dailyMsgCount ?? 0;
            const ratioLeft =
              dailyLimit > 0 ? Math.max(0, Math.min(1, remaining / dailyLimit)) : 1;
            const barColor =
              remaining === 0
                ? "bg-[#FF453A]"
                : ratioLeft <= 0.2
                ? "bg-[#FF9F0A]"
                : "bg-[#F5F5F7]";
            const remainingPct = Math.max(0, Math.min(100, ratioLeft * 100));

            return (
              <button
                type="button"
                onClick={() => setUpgradeModalOpen(true)}
                className="ios-row-press w-full min-h-[44px] rounded-[14px] bg-[#1C1C1E] hover:bg-[#242426] border border-white/[0.06] px-3 py-2.5 text-left space-y-2"
                aria-label={`${label} plan, ${
                  isUnlimited ? "Unlimited messages" : `${remaining} of ${dailyLimit} messages left`
                }. Open plans.`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-white">
                    {label}
                  </span>

                  <span
                    key={`${tier}-${used}`}
                    className="ios-quota-tick text-[11.5px] font-medium tabular-nums inline-flex items-center gap-1.5"
                  >
                    {isUnlimited ? (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-[#30D158]" aria-hidden="true" />
                        <span className="text-[#30D158]">Unlimited</span>
                      </>
                    ) : (
                      <span
                        className={
                          remaining === 0
                            ? "text-[#FF453A]"
                            : ratioLeft <= 0.2
                            ? "text-[#FF9F0A]"
                            : "text-[#A1A1AA]"
                        }
                      >
                        {remaining} / {dailyLimit} messages left
                      </span>
                    )}
                  </span>
                </div>

                {!isUnlimited && (
                  <div className="h-[2.5px] rounded-full bg-[#2C2C2E] overflow-hidden">
                    <div
                      style={{ width: `${remainingPct}%`, animationDelay: "120ms" }}
                      className={`ios-bar-grow h-full rounded-full transition-[width,background-color] duration-300 ${barColor}`}
                    />
                  </div>
                )}
              </button>
            );
          })()
        )}
      </div>

      {/* Apple iPadOS Account Footer */}
      <div className="p-2.5 pt-1">
        <button
          type="button"
          onClick={() => {
            setActiveTab("account");
            setMobileNavOpen(false);
          }}
          className={`ios-row-press w-full rounded-[12px] p-2 flex items-center gap-2.5 text-left ${
            activeTab === "account"
              ? "bg-[#0A84FF]/15"
              : "hover:bg-white/[0.06]"
          }`}
        >
          {user.photoURL ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.photoURL}
              alt={accountDisplayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover shrink-0 bg-[#2C2C2E]"
            />
          ) : (
            <span
              style={{
                background: getAppleMonogramGradient(undefined, accountDisplayName),
              }}
              className="w-9 h-9 rounded-full text-white text-[13px] font-semibold flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
            >
              {accountInitials}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div
              className={`text-[13.5px] font-semibold truncate ${
                activeTab === "account" ? "text-[#0A84FF]" : "text-white"
              }`}
            >
              {accountDisplayName}
            </div>
            <div className="text-[11.5px] text-[#8E8E93] truncate">
              {user.isAnonymous ? "Guest account" : user.email || "Account settings"}
            </div>
          </div>
          <ChevronRight
            className="w-4 h-4 text-[#636366] shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>
      </div>
    </aside>
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-black norys-ios-app">
      {/* Mobile Top Bar */}
      <header className="md:hidden px-4 h-12 border-b border-white/[0.08] bg-[#121214]/85 backdrop-blur-xl flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="p-1.5 rounded-full text-[#0A84FF] hover:bg-white/[0.06]"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <span className="text-[16px] font-semibold text-white">Norys</span>
        <div className="w-8" aria-hidden="true" />
      </header>

      {/* Desktop Sidebar */}
      <div className="hidden md:flex h-full p-2.5 pr-0">{navContent}</div>

      {/* Mobile Nav Drawer */}
      {mobileNavOpen && (
        <div
          className="ios-backdrop-in fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-sm flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="ios-drawer-left h-full" onClick={(e) => e.stopPropagation()}>
            {navContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div aria-live="polite">
          {syncError && (
            <div className="px-4 py-2 bg-[#FF453A]/15 border-b border-[#FF453A]/30 text-xs text-[#FF6961] flex items-center justify-between">
              <span><ErrorNoticeText message={syncError} /></span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="text-[#FF6961] hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>

        {activeTab === "chat" && (
          <ChatView
            uid={user.uid}
            chat={activeChat}
            character={activeCharacter}
            characterChats={characterChats}
            personas={personas}
            settings={settings}
            activePreset={activePreset}
            onSelectChat={(id) => setSelectedChatId(id)}
            onNewChatForCharacter={handleStartChat}
            onSelectPersona={(id) =>
              handleUpdateGlobalSettings({ activePersonaId: id })
            }
            onUpdateGlobalSettings={handleUpdateGlobalSettings}
            onUpdatePresetSamplers={handleUpdatePresetSamplers}
            onDeleteChat={(target) => setChatsToDelete([target])}
            onSavePersona={(input, existingId) =>
              savePersona(user.uid, input, existingId)
            }
            onDeletePersona={(id) => deletePersona(user.uid, id)}
            onGoToPersonas={() => setActiveTab("personas")}
            onGoToStudio={(characterId) => {
              if (characterId) setStudioSelectedCharacterId(characterId);
              setActiveTab("studio");
            }}
            tierSnapshot={tierSnapshot}
            tierLoading={tierLoading}
            onOpenUpgradeModal={() => setUpgradeModalOpen(true)}
            onApplyQuotaHeaders={handleApplyQuotaHeaders}
            onTierSnapshotUpdate={handleTierSnapshotUpdate}
          />
        )}

        {activeTab === "chats" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden ios-view-in">
            <ChatsView
              chats={chats}
              characters={characters}
              activeChatId={activeChat?.id ?? null}
              onOpenChat={(id) => {
                setSelectedChatId(id);
                setActiveTab("chat");
              }}
              onStartNewChat={handleStartChat}
              onRenameChat={(chatId, title) =>
                updateChatMetadata(user.uid, chatId, { title })
              }
              onDeleteChat={async (chatId) => {
                const found = chats.find((c) => c.id === chatId);
                if (found) setChatsToDelete([found]);
              }}
              onDeleteChats={(chatIds) => {
                const targets = chats.filter((c) => chatIds.includes(c.id));
                if (targets.length > 0) setChatsToDelete(targets);
              }}
              onGoToStudio={() => setActiveTab("studio")}
            />
          </div>
        )}

        {activeTab === "discover" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden ios-view-in">
            <DiscoverView
              existingCharacters={myCharacters}
              publicCharacters={publicCharacters}
              onSaveCard={(input: CharacterCardInput, existingId?: string) =>
                saveCharacterCard(input, existingId, user.uid)
              }
              onStartChat={handleStartChat}
              onOpenInStudio={(characterId) => {
                setStudioSelectedCharacterId(characterId);
                setActiveTab("studio");
              }}
            />
          </div>
        )}

        {activeTab === "studio" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden ios-view-in">
            <StudioView
              characters={myCharacters}
              initialSelectedId={studioSelectedCharacterId}
              onSaveCard={(input: CharacterCardInput, existingId?: string) =>
                saveCharacterCard(input, existingId, user.uid)
              }
              onDeleteCard={(id) => deleteCharacterCard(id)}
              onStartChat={handleStartChat}
            />
          </div>
        )}

        {activeTab === "personas" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden ios-view-in">
            <PersonasView
              personas={personas}
              activePersonaId={settings?.activePersonaId ?? ""}
              onSavePersona={(input, existingId) =>
                savePersona(user.uid, input, existingId)
              }
              onDeletePersona={(id) => deletePersona(user.uid, id)}
              onSetActivePersona={(id) =>
                handleUpdateGlobalSettings({ activePersonaId: id })
              }
            />
          </div>
        )}

        {activeTab === "account" && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden ios-view-in">
            <AccountView
              user={user}
              settings={settings}
              activePersona={activePersona}
              chatsCount={chats.length}
              charactersCount={myCharacters.length}
              personasCount={personas.length}
              onUpdateGlobalSettings={handleUpdateGlobalSettings}
              onNavigateTab={(tab) => setActiveTab(tab)}
              tierSnapshot={tierSnapshot}
              tierLoading={tierLoading}
              onOpenUpgradeModal={() => setUpgradeModalOpen(true)}
            />
          </div>
        )}
      </main>

      {/* iOS New Chat Modal Sheet */}
      {quickNewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-chat-sheet-title"
          className="ios-backdrop-in fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!startingSidebarCharId) setQuickNewOpen(false);
          }}
        >
          <div
            className="ios-sheet-in w-full max-w-lg max-h-[80vh] flex flex-col rounded-[24px] bg-[#1C1C1E] border border-white/[0.08] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Classic iOS Sheet Nav Header */}
            <div className="px-5 h-14 border-b border-[#38383A]/70 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                disabled={startingSidebarCharId !== null}
                onClick={() => setQuickNewOpen(false)}
                className="text-[15px] font-normal text-[#0A84FF] hover:text-[#409CFF] transition-colors disabled:opacity-40"
              >
                Cancel
              </button>
              <h3
                id="new-chat-sheet-title"
                className="text-[16px] font-semibold text-white"
              >
                New chat
              </h3>
              <button
                type="button"
                onClick={() => {
                  setQuickNewOpen(false);
                  setActiveTab("studio");
                  setMobileNavOpen(false);
                }}
                className="text-[14px] font-medium text-[#0A84FF] hover:text-[#409CFF] transition-colors"
              >
                Characters
              </button>
            </div>

            {/* Sticky Search Bar */}
            {myCharacters.length > 0 && (
              <div className="px-4 pt-3.5 pb-2.5 border-b border-[#38383A]/50 shrink-0">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    autoFocus
                    aria-label="Search characters to start chat"
                    value={quickNewSearch}
                    onChange={(e) => setQuickNewSearch(e.target.value)}
                    placeholder="Search by name, tagline, or tag…"
                    className="w-full h-10 rounded-[12px] bg-[#2C2C2E] pl-9 pr-8 text-[14px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#0A84FF]/60"
                  />
                  {quickNewSearch && (
                    <button
                      type="button"
                      onClick={() => setQuickNewSearch("")}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-white"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Character Grid */}
            <div className="flex-1 overflow-y-auto p-4">
              {myCharacters.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-[14px] text-[#8E8E93]">
                    You haven&apos;t created any characters yet.
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickNewOpen(false);
                        setActiveTab("discover");
                        setMobileNavOpen(false);
                      }}
                      className="h-9 px-4 rounded-full bg-[#0A84FF] hover:bg-[#409CFF] text-white text-[13px] font-semibold transition-colors"
                    >
                      Browse Discover
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickNewOpen(false);
                        setActiveTab("studio");
                        setMobileNavOpen(false);
                      }}
                      className="h-9 px-4 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-white text-[13px] font-medium transition-colors"
                    >
                      Create one
                    </button>
                  </div>
                </div>
              ) : filteredQuickNewChars.length === 0 ? (
                <p className="py-10 text-center text-[13px] text-[#8E8E93]">
                  No characters match your search
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredQuickNewChars.map((char, idx) => (
                    <button
                      key={char.id}
                      type="button"
                      disabled={startingSidebarCharId !== null}
                      onClick={() => void handleQuickStartFromSidebar(char)}
                      style={{ animationDelay: `${Math.min(idx, 8) * 20}ms` }}
                      className="ios-list-item ios-row-press rounded-[14px] bg-[#2C2C2E] hover:bg-[#3A3A3C] p-3 flex items-start gap-3 text-left disabled:opacity-50"
                    >
                      <AvatarBadge character={char} size="md" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-white truncate">
                            {char.name}
                          </span>
                          {startingSidebarCharId === char.id && (
                            <Loader2
                              className="w-3.5 h-3.5 animate-spin text-[#0A84FF] shrink-0"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-[12px] text-[#A1A1AA] line-clamp-1">
                          {char.tagline || "Start new conversation"}
                        </p>
                        {char.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {char.tags.slice(0, 2).map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded-full bg-[#1C1C1E] text-[10px] text-[#8E8E93]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unified iOS Delete Chat Confirmation Alert */}
      {chatsToDelete.length > 0 && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-chat-title"
          aria-describedby="delete-chat-desc"
          className="ios-backdrop-in fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!deletingChat) setChatsToDelete([]);
          }}
        >
          <div
            className="ios-alert-in w-full max-w-[320px] rounded-[20px] bg-[#1C1C1E] border border-white/[0.08] overflow-hidden shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4 space-y-1.5">
              <h3
                id="delete-chat-title"
                className="text-[17px] font-semibold text-white"
              >
                {chatsToDelete.length === 1
                  ? "Delete chat?"
                  : `Delete ${chatsToDelete.length} chats?`}
              </h3>
              <p
                id="delete-chat-desc"
                className="text-[13px] text-[#A1A1AA] leading-snug"
              >
                {chatsToDelete.length === 1
                  ? `This will permanently remove “${chatsToDelete[0].title}” and all its messages.`
                  : `This will permanently remove ${chatsToDelete.length} selected conversations and all their messages.`}
              </p>
            </div>
            <div className="grid grid-cols-2 border-t border-[#38383A]/70 divide-x divide-[#38383A]/70">
              <button
                type="button"
                disabled={deletingChat}
                onClick={() => setChatsToDelete([])}
                className="h-11 text-[15px] font-normal text-[#0A84FF] hover:bg-white/[0.05] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingChat}
                onClick={() => void handleConfirmDeleteChat()}
                className="h-11 text-[15px] font-semibold text-[#FF453A] hover:bg-[#FF453A]/10 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {deletingChat && (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                )}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
      <TierUpgradeModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        tierSnapshot={tierSnapshot}
        onTierUpdated={(snapshot) => setTierSnapshot(snapshot)}
      />
    </div>
  );
}
