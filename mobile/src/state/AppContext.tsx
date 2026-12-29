/**
 * AppContext — mobile equivalent of web `DashboardShell`'s data layer.
 *
 * Owns the signed-in user + every Appwrite table subscription (settings,
 * presets, characters, personas, chats), the default-row bootstrap, tier
 * snapshot refresh, and chat selection. Screens read from here instead of each
 * subscribing on their own.
 *
 * Mirrors web semantics:
 *  - subscribe* callbacks fire initial data + on every realtime row event.
 *  - Bootstrap seeds a default preset + settings row the first time an account
 *    has neither.
 *  - Quota headers from `/api/llm/chat` (`X-Norys-*`) update the snapshot.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, type AppStateStatus, Text, View } from "react-native";

import {
  fetchCurrentAppUser,
  hydrateAppwriteStorage,
  isStorageHydrated,
  onAuthChanged,
  signInAsGuest,
  signInWithEmail,
  createEmailAccount,
  signOutCurrentSession,
  type AppUser,
} from "../lib/appwrite/client";
import {
  createChatSession,
  createDefaultPreset,
  deleteChatSessions,
  notifyTable,
  subscribeCharacters,
  subscribeChats,
  subscribePersonas,
  subscribePresets,
  subscribeUserSettings,
  updateChatMetadata,
  upsertUserSettings,
  saveCharacterCard,
  updatePresetSamplers,
  type ApiPreset,
  type CharacterCard,
  type CharacterCardInput,
  type ChatSession,
  type UserPersona,
  type UserSettings,
} from "../lib/schema";
import {
  APPWRITE_TABLES,
  fetchWithAppwriteAuth,
} from "../lib/appwrite/client";
import { reportClientError } from "../lib/errors";
import {
  DEFAULT_FREE_SNAPSHOT,
  TIER_POLICIES,
  normalizeTier,
  type UserTierSnapshot,
} from "../lib/tiers/config";
import { isOnline, startConnectivityWatch, stopConnectivityWatch, subscribeConnectivity } from "../lib/net";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AuthStatus = "booting" | "signedOut" | "signedIn";

export interface AppContextValue {
  // auth
  authStatus: AuthStatus;
  user: AppUser | null;
  authError: string | null;
  signInGuest: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;

  // connectivity
  online: boolean;
  retrySync: () => void;

  // data
  settings: UserSettings | null;
  presets: ApiPreset[];
  characters: CharacterCard[];
  personas: UserPersona[];
  chats: ChatSession[];
  syncError: string | null;
  clearSyncError: () => void;
  dataReady: boolean;

  // derived
  myCharacters: CharacterCard[];
  publicCharacters: CharacterCard[];
  activePreset: ApiPreset | null;
  activePersona: UserPersona | null;
  selectedChatId: string | null;
  setSelectedChatId: (id: string | null) => void;
  activeChat: ChatSession | null;
  activeCharacter: CharacterCard | null;

  // tier
  tierSnapshot: UserTierSnapshot;
  tierLoading: boolean;
  refreshTier: () => Promise<void>;
  applyQuotaHeaders: (headers: Headers) => void;
  setTierSnapshot: (next: UserTierSnapshot) => void;

  // actions
  startChat: (character: CharacterCard, titleOverride?: string) => Promise<string>;
  updateSettings: (
    patch: Partial<
      Pick<UserSettings, "writingStyle" | "customSystemPrompt" | "activePersonaId" | "activePresetId">
    >
  ) => Promise<void>;
  updateSamplers: (patch: Parameters<typeof updatePresetSamplers>[2]) => Promise<void>;
  deleteChats: (chatIds: string[]) => Promise<void>;
  renameChat: (chatId: string, title: string) => Promise<void>;
  saveCharacter: (
    input: CharacterCardInput,
    existingId?: string
  ) => Promise<string>;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const AppContext = createContext<AppContextValue | null>(null);

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>("booting");
  const [user, setUser] = useState<AppUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [presets, setPresets] = useState<ApiPreset[]>([]);
  const [characters, setCharacters] = useState<CharacterCard[]>([]);
  const [personas, setPersonas] = useState<UserPersona[]>([]);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [dataReady, setDataReady] = useState(false);
  const [selectedChatId, setSelectedChatIdState] = useState<string | null>(null);

  const [tierSnapshot, setTierSnapshotState] =
    useState<UserTierSnapshot>(DEFAULT_FREE_SNAPSHOT);
  const [tierLoading, setTierLoading] = useState(true);

  const [online, setOnline] = useState(isOnline());
  // Bumped whenever the app returns to the foreground. Re-running the table
  // subscription effect re-fetches every table and re-opens realtime channels,
  // which recovers from sockets the OS dropped while the app was backgrounded.
  const [resumeTick, setResumeTick] = useState(0);

  // --- connectivity ------------------------------------------------------

  useEffect(() => {
    startConnectivityWatch();
    const unsubscribe = subscribeConnectivity((next) => setOnline(next));
    const appStateSub = AppState.addEventListener("change", (status: AppStateStatus) => {
      if (status === "active") setResumeTick((t) => t + 1);
    });
    return () => {
      unsubscribe();
      appStateSub.remove();
      stopConnectivityWatch();
    };
  }, []);

  // --- auth boot ---------------------------------------------------------

  const resolveUser = useCallback(async () => {
    try {
      await hydrateAppwriteStorage();
      const current = await fetchCurrentAppUser();
      setUser(current);
      setAuthStatus(current ? "signedIn" : "signedOut");
      if (!current) {
        setDataReady(false);
        setTierLoading(false);
      }
    } catch (err) {
      console.warn("[Norys auth boot]", err);
      setUser(null);
      setAuthStatus("signedOut");
      setTierLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isStorageHydrated()) {
        await hydrateAppwriteStorage();
      }
      if (cancelled) return;
      await resolveUser();
    })();
    return () => {
      cancelled = true;
    };
  }, [resolveUser]);

  // Re-resolve when the session layer notifies (sign in/out anywhere).
  useEffect(() => {
    return onAuthChanged(() => {
      void resolveUser();
    });
  }, [resolveUser]);

  // --- auth actions ------------------------------------------------------

  const withAuthAction = useCallback(
    async (fn: () => Promise<void>) => {
      setAuthError(null);
      try {
        await fn();
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : "Could not complete sign-in."
        );
        throw err;
      }
    },
    []
  );

  const signInGuest = useCallback(
    () => withAuthAction(() => signInAsGuest()),
    [withAuthAction]
  );

  const signInEmail = useCallback(
    (email: string, password: string) =>
      withAuthAction(() => signInWithEmail(email, password)),
    [withAuthAction]
  );

  const signUpEmail = useCallback(
    (email: string, password: string, name?: string) =>
      withAuthAction(() => createEmailAccount(email, password, name)),
    [withAuthAction]
  );

  const signOut = useCallback(async () => {
    await signOutCurrentSession();
    setSelectedChatIdState(null);
    setUser(null);
    setAuthStatus("signedOut");
    setDataReady(false);
  }, []);

  const refreshUser = useCallback(async () => {
    const current = await fetchCurrentAppUser();
    setUser(current);
    if (!current) {
      setAuthStatus("signedOut");
    } else {
      setAuthStatus("signedIn");
    }
  }, []);

  // --- tier --------------------------------------------------------------

  const refreshTier = useCallback(async () => {
    if (!user) return;
    setTierLoading(true);
    try {
      const res = await fetchWithAppwriteAuth("/api/account/tier", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as UserTierSnapshot;
        setTierSnapshotState(data);
      }
    } catch {
      // Keep previous snapshot on transient failure.
    } finally {
      setTierLoading(false);
    }
  }, [user]);

  const userUid = user?.uid;

  useEffect(() => {
    if (authStatus !== "signedIn" || !user) return;
    void refreshTier();
  }, [authStatus, user, refreshTier]);

  const applyQuotaHeaders = useCallback((headers: Headers) => {
    const rawCount = headers.get("X-Norys-Daily-Count");
    const rawRemaining = headers.get("X-Norys-Daily-Remaining");
    const rawTier = headers.get("X-Norys-Tier");
    if (rawCount === null && rawRemaining === null && rawTier === null) return;

    setTierSnapshotState((prev) => {
      const nextTier = rawTier ? normalizeTier(rawTier) : prev.tier;
      const policy = TIER_POLICIES[nextTier];
      const parsedCount =
        rawCount !== null && Number.isFinite(Number(rawCount))
          ? Math.max(0, Math.floor(Number(rawCount)))
          : prev.dailyMsgCount;
      const isUnlimited = rawRemaining === "unlimited" || policy.showUnlimited;
      const parsedRemaining = isUnlimited
        ? null
        : rawRemaining !== null && Number.isFinite(Number(rawRemaining))
          ? Math.max(0, Math.floor(Number(rawRemaining)))
          : Math.max(0, policy.dailyMessageLimit - parsedCount);

      return {
        ...prev,
        tier: nextTier,
        rawTier: nextTier,
        label: policy.label,
        dailyMsgCount: parsedCount,
        dailyLimit: isUnlimited ? null : policy.dailyMessageLimit,
        remaining: parsedRemaining,
        isUnlimited,
      };
    });
  }, []);

  const retrySync = useCallback(() => setResumeTick((tick) => tick + 1), []);

  const setTierSnapshot = useCallback((next: UserTierSnapshot) => {
    setTierSnapshotState(next);
  }, []);

  // --- table subscriptions ----------------------------------------------

  const initAttemptedRef = useRef(false);

  useEffect(() => {
    if (authStatus !== "signedIn" || !userUid) return;
    // Offline: keep whatever data is already in state and wait for the
    // connectivity flip (which re-runs this effect) instead of churning.
    if (!online) return;

    initAttemptedRef.current = false;
    const uid = userUid;
    let settingsLoaded = false;
    let presetsLoaded = false;
    let currentSettings: UserSettings | null = null;
    let currentPresets: ApiPreset[] = [];
    let cancelled = false;

    const onError = (err: Error) => setSyncError(reportClientError("NOR-202", err));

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
        if (!cancelled) setSettings(s);
        void maybeBootstrapDefaults();
      },
      onError
    );

    const unsubPresets = subscribePresets(
      uid,
      (list) => {
        presetsLoaded = true;
        currentPresets = list;
        if (!cancelled) setPresets(list);
        void maybeBootstrapDefaults();
      },
      onError
    );

    const unsubChars = subscribeCharacters(
      (list) => {
        if (!cancelled) setCharacters(list);
      },
      onError
    );

    const unsubPersonas = subscribePersonas(
      uid,
      (list) => {
        if (!cancelled) setPersonas(list);
      },
      onError
    );

    const unsubChats = subscribeChats(
      uid,
      (list) => {
        if (cancelled) return;
        setChats(list);
        setSelectedChatIdState((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
        setDataReady(true);
      },
      onError
    );

    return () => {
      cancelled = true;
      unsubSettings();
      unsubPresets();
      unsubChars();
      unsubPersonas();
      unsubChats();
    };
  }, [authStatus, userUid, online, resumeTick]);

  // --- derived -----------------------------------------------------------

  const myCharacters = useMemo(
    () => characters.filter((c) => c.ownerId === user?.uid),
    [characters, user?.uid]
  );

  const publicCharacters = useMemo(
    () => characters.filter((c) => c.isPublic && c.ownerId !== user?.uid),
    [characters, user?.uid]
  );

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

  // --- actions -----------------------------------------------------------

  const setSelectedChatId = useCallback((id: string | null) => {
    setSelectedChatIdState(id);
  }, []);

  const startChat = useCallback(
    async (character: CharacterCard, titleOverride?: string): Promise<string> => {
      if (!user) throw new Error("Not signed in.");
      const userName = activePersona?.name || "User";
      const greeting = character.firstMessage
        ? substituteChatPlaceholders(character.firstMessage, character.name, userName)
        : "";
      const existingCount = chats.filter((c) => c.characterId === character.id).length;
      const baseTitle = titleOverride?.trim() || character.name;
      const title =
        existingCount === 0 ? baseTitle : `${baseTitle} #${existingCount + 1}`;
      const chatId = await createChatSession(user.uid, character, greeting, title);
      setSelectedChatIdState(chatId);
      return chatId;
    },
    [user, chats, activePersona]
  );

  const updateSettings = useCallback(
    async (
      patch: Partial<
        Pick<UserSettings, "writingStyle" | "customSystemPrompt" | "activePersonaId" | "activePresetId">
      >
    ) => {
      if (!user) throw new Error("Not signed in.");
      const settingId = settings?.id ?? "default";
      await upsertUserSettings(user.uid, settingId, patch, !settings);
      notifyTable(APPWRITE_TABLES.settings);
    },
    [user, settings]
  );

  const updateSamplers = useCallback(
    async (patch: Parameters<typeof updatePresetSamplers>[2]) => {
      if (!user || !activePreset) return;
      await updatePresetSamplers(user.uid, activePreset.id, patch);
      notifyTable(APPWRITE_TABLES.presets);
    },
    [user, activePreset]
  );

  const deleteChats = useCallback(
    async (chatIds: string[]) => {
      if (!user || chatIds.length === 0) return;
      try {
        await deleteChatSessions(user.uid, chatIds);
        const target = new Set(chatIds);
        setSelectedChatIdState((prev) => {
          if (prev && target.has(prev)) {
            const remaining = chats.filter((c) => !target.has(c.id));
            return remaining[0]?.id ?? null;
          }
          return prev;
        });
      } catch (err) {
        setSyncError(reportClientError("NOR-205", err));
        throw err;
      }
    },
    [user, chats]
  );

  const renameChat = useCallback(
    async (chatId: string, title: string) => {
      if (!user) return;
      await updateChatMetadata(user.uid, chatId, { title: title.trim() });
      notifyTable(APPWRITE_TABLES.chats);
    },
    [user]
  );

  const saveCharacter = useCallback(
    async (input: CharacterCardInput, existingId?: string): Promise<string> => {
      if (!user) throw new Error("Not signed in.");
      const id = await saveCharacterCard(input, existingId, user.uid);
      notifyTable(APPWRITE_TABLES.characters);
      return id;
    },
    [user]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      authStatus,
      user,
      authError,
      signInGuest,
      signInEmail,
      signUpEmail,
      signOut,
      refreshUser,
      online,
      retrySync,
      settings,
      presets,
      characters,
      personas,
      chats,
      syncError,
      clearSyncError: () => setSyncError(null),
      dataReady,
      myCharacters,
      publicCharacters,
      activePreset,
      activePersona,
      selectedChatId,
      setSelectedChatId,
      activeChat,
      activeCharacter,
      tierSnapshot,
      tierLoading,
      refreshTier,
      applyQuotaHeaders,
      setTierSnapshot,
      startChat,
      updateSettings,
      updateSamplers,
      deleteChats,
      renameChat,
      saveCharacter,
    }),
    [
      authStatus,
      user,
      authError,
      signInGuest,
      signInEmail,
      signUpEmail,
      signOut,
      refreshUser,
      online,
      retrySync,
      settings,
      presets,
      characters,
      personas,
      chats,
      syncError,
      dataReady,
      myCharacters,
      publicCharacters,
      activePreset,
      activePersona,
      selectedChatId,
      setSelectedChatId,
      activeChat,
      activeCharacter,
      tierSnapshot,
      tierLoading,
      refreshTier,
      applyQuotaHeaders,
      setTierSnapshot,
      startChat,
      updateSettings,
      updateSamplers,
      deleteChats,
      renameChat,
      saveCharacter,
    ]
  );

  return <AppContext.Provider value={value}><View style={{ flex: 1 }}>{!online && <View testID="offline-banner" accessibilityRole="alert" accessibilityLabel="You are offline" style={{ minHeight: 34, justifyContent: "center", alignItems: "center", backgroundColor: "#242632", paddingHorizontal: 12 }}><Text style={{ color: "#d8d9df", fontSize: 12 }}>You’re offline · messages will retry when you reconnect</Text></View>}{children}</View></AppContext.Provider>;
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside <AppProvider>.");
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Local helper (mirrors web `substitutePlaceholders`)
// ---------------------------------------------------------------------------

function substituteChatPlaceholders(
  template: string,
  charName: string,
  userName: string
): string {
  return template
    .replaceAll("{{char}}", charName)
    .replaceAll("{{user}}", userName)
    .replaceAll("<BOT>", charName)
    .replaceAll("<USER>", userName);
}
