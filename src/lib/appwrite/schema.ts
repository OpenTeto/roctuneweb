"use client";

import {
  AppwriteException,
  Channel,
  ID,
  Models,
  Permission,
  Query,
  Role,
} from "appwrite";
import {
  APPWRITE_DATABASE_ID,
  APPWRITE_TABLES,
  getAppwriteJwt,
  getAppwriteRealtime,
  getAppwriteTablesDB,
} from "@/lib/appwrite/client";
import {
  parseSideCharacterAvatarsJson,
  SideCharacterAvatarMap,
} from "@/lib/chat/npcAvatars";
import {
  DEFAULT_SAMPLERS,
  EMPTY_LIVE_MIND_STATE,
  LLM_CONFIG,
  normalizeNpcProfiles,
  NpcProfile,
  serializeLiveMindState,
  StyleOverride,
  WritingStyle,
} from "@/lib/llm/config";

function parseSideCharactersJson(raw: unknown): NpcProfile[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    return normalizeNpcProfiles(JSON.parse(raw), 6);
  } catch {
    return [];
  }
}

export type CardType = "CHARACTER" | "SCENARIO";
export type AvatarType = "DRAWABLE" | "BASE64" | "INITIALS";
export type MessageRole = "USER" | "ASSISTANT";
export type MemorySource = "USER" | "AI";

export interface UserSettings {
  id: string;
  activePresetId: string;
  writingStyle: WritingStyle;
  customSystemPrompt: string;
  activePersonaId: string;
  startersSeeded: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ApiPreset {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  temperature: number;
  minP: number;
  topP: number;
  repetitionPenalty: number;
  maxTokens: number;
  contextLimit: number;
  createdAt: number;
  updatedAt: number;
}

export interface CharacterCard {
  id: string;
  cardType: CardType;
  name: string;
  tagline: string;
  personality: string;
  backstory: string;
  appearance: string;
  scenario: string;
  firstMessage: string;
  exampleDialogues: string;
  tags: string[];
  customRules: string;
  sideCharacters?: NpcProfile[];
  sideCharacterAvatars?: SideCharacterAvatarMap;
  ownerId?: string;
  isPublic?: boolean;
  avatarType: AvatarType;
  avatarValue: string;
  avatarColorHex: string;
  createdAt: number;
  updatedAt: number;
}

export type CharacterCardInput = Omit<CharacterCard, "id" | "createdAt" | "updatedAt">;

export interface UserPersona {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatSession {
  id: string;
  characterId: string;
  characterName: string;
  title: string;
  memorySummary: string;
  summaryUpToOrder: number;
  authorsNote: string;
  liveState: string;
  sideCharacterAvatars?: SideCharacterAvatarMap;
  styleOverride: StyleOverride;
  useSamplerOverride: boolean;
  temperatureOverride: number;
  topPOverride: number;
  minPOverride: number;
  repetitionPenaltyOverride: number;
  maxTokensOverride: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  swipes: string[];
  activeSwipeIndex: number;
  orderIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMemory {
  id: string;
  text: string;
  source: MemorySource;
  createdAt: number;
}

type RawRow = Models.DefaultRow & Record<string, unknown>;

function requireTablesDB() {
  const db = getAppwriteTablesDB();
  if (!db) {
    throw new Error("Appwrite TablesDB is not initialized.");
  }
  return db;
}

export function generateDocId(): string {
  return ID.unique();
}

function defaultSettingRowId(uid: string): string {
  const safe = uid.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 32) || "user";
  return `st_${safe}`;
}

function defaultPresetRowId(uid: string): string {
  const safe = uid.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 32) || "user";
  return `pr_${safe}`;
}

function userRowPermissions(uid: string): string[] {
  return [
    Permission.read(Role.user(uid)),
    Permission.update(Role.user(uid)),
    Permission.delete(Role.user(uid)),
  ];
}

function toMillis(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
  if (typeof val === "string") {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function clampNum(val: number, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || Number.isNaN(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function clampInt(val: number, min: number, max: number, fallback: number): number {
  return Math.round(clampNum(val, min, max, fallback));
}

function clampStr(val: unknown, maxLen: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.slice(0, maxLen);
}

function parseSwipesJson(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const list = raw.filter((s): s is string => typeof s === "string").slice(0, 30);
    return list.length > 0 ? list : [""];
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const list = parsed.filter((s): s is string => typeof s === "string").slice(0, 30);
        return list.length > 0 ? list : [""];
      }
    } catch {
      return [raw];
    }
  }
  return [""];
}

async function listAllRows(
  tableId: string,
  baseQueries: string[] = []
): Promise<RawRow[]> {
  const db = requireTablesDB();
  const all: RawRow[] = [];
  let cursor: string | null = null;

  while (true) {
    const queries = [...baseQueries, Query.limit(100)];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }
    const res = await db.listRows<RawRow>({
      databaseId: APPWRITE_DATABASE_ID,
      tableId,
      queries,
    });
    all.push(...res.rows);
    if (res.rows.length < 100) break;
    cursor = res.rows[res.rows.length - 1].$id;
  }

  return all;
}

// Local per-table listener registry so mutations reflect immediately even if WebSocket lags
const localTableListeners = new Map<string, Set<() => void>>();

function notifyTable(tableId: string) {
  const set = localTableListeners.get(tableId);
  if (!set) return;
  set.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore listener errors
    }
  });
}

function subscribeTable<T>(
  tableId: string,
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  onError?: (err: Error) => void
): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeSub: { unsubscribe: () => Promise<void> } | null = null;
  let initialSucceeded = false;

  const runFetch = async () => {
    if (disposed) return;
    try {
      const data = await fetcher();
      if (!disposed) {
        initialSucceeded = true;
        onData(data);
      }
    } catch (err) {
      if (!disposed) {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  const scheduleFetch = () => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void runFetch();
    }, 50);
  };

  let listeners = localTableListeners.get(tableId);
  if (!listeners) {
    listeners = new Set();
    localTableListeners.set(tableId, listeners);
  }
  listeners.add(scheduleFetch);

  void runFetch();

  const realtime = getAppwriteRealtime();
  if (realtime) {
    const channel = Channel.tablesdb(APPWRITE_DATABASE_ID).table(tableId).row();
    void realtime
      .subscribe(channel, () => {
        scheduleFetch();
      })
      .then((sub) => {
        if (disposed) {
          void sub.unsubscribe().catch(() => {});
        } else {
          activeSub = sub;
        }
      })
      .catch((err) => {
        if (!disposed && !initialSucceeded) {
          onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      });
  }

  return () => {
    disposed = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    localTableListeners.get(tableId)?.delete(scheduleFetch);
    if (activeSub) {
      const sub = activeSub;
      activeSub = null;
      void sub.unsubscribe().catch(() => {});
    }
  };
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

export function subscribeUserSettings(
  uid: string,
  onData: (settings: UserSettings | null) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.settings,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.settings, [
        Query.equal("userId", uid),
      ]);
      if (rows.length === 0) return null;
      const defaultId = defaultSettingRowId(uid);
      const preferred =
        rows.find((r) => r.$id === defaultId || r.$id === "default") ?? rows[0];
      return {
        id: preferred.$id,
        activePresetId: clampStr(preferred.activePresetId, 128),
        writingStyle:
          preferred.writingStyle === "CINEMATIC" || preferred.writingStyle === "CUSTOM"
            ? preferred.writingStyle
            : "GROUNDED_MODERN",
        customSystemPrompt: clampStr(preferred.customSystemPrompt, 8000),
        activePersonaId: clampStr(preferred.activePersonaId, 128),
        startersSeeded: Boolean(preferred.startersSeeded),
        createdAt: toMillis(preferred.createdAt ?? preferred.$createdAt),
        updatedAt: toMillis(preferred.updatedAt ?? preferred.$updatedAt),
      };
    },
    onData,
    onError
  );
}

export function subscribePresets(
  uid: string,
  onData: (presets: ApiPreset[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.presets,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.presets, [
        Query.equal("userId", uid),
      ]);
      const list: ApiPreset[] = rows.map((d) => ({
        id: d.$id,
        name: clampStr(d.name, 80, "Default"),
        baseUrl: clampStr(d.baseUrl, 500, LLM_CONFIG.baseUrl),
        apiKey: clampStr(d.apiKey, 500, LLM_CONFIG.apiKey),
        modelId: clampStr(d.modelId, 200, LLM_CONFIG.modelId),
        temperature: clampNum(
          Number(d.temperature),
          0,
          2.5,
          DEFAULT_SAMPLERS.temperature
        ),
        minP: clampNum(Number(d.minP), 0, 1, DEFAULT_SAMPLERS.minP),
        topP: clampNum(Number(d.topP), 0, 1, DEFAULT_SAMPLERS.topP),
        repetitionPenalty: clampNum(
          Number(d.repetitionPenalty),
          0.8,
          2.0,
          DEFAULT_SAMPLERS.repetitionPenalty
        ),
        maxTokens: clampInt(
          Number(d.maxTokens),
          16,
          16384,
          DEFAULT_SAMPLERS.maxTokens
        ),
        contextLimit: clampInt(
          Number(d.contextLimit),
          512,
          262144,
          DEFAULT_SAMPLERS.contextLimit
        ),
        createdAt: toMillis(d.createdAt ?? d.$createdAt),
        updatedAt: toMillis(d.updatedAt ?? d.$updatedAt),
      }));
      list.sort((a, b) => a.createdAt - b.createdAt);
      return list;
    },
    onData,
    onError
  );
}

export function subscribeCharacters(
  onData: (characters: CharacterCard[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.characters,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.characters);
      const list: CharacterCard[] = rows.map((d) => ({
        id: d.$id,
        cardType: d.cardType === "SCENARIO" ? "SCENARIO" : "CHARACTER",
        name: clampStr(d.name, 120, "Unnamed"),
        tagline: clampStr(d.tagline, 280),
        personality: clampStr(d.personality, 6000),
        backstory: clampStr(d.backstory, 8000),
        appearance: clampStr(d.appearance, 3000),
        scenario: clampStr(d.scenario, 6000),
        firstMessage: clampStr(d.firstMessage, 8000),
        exampleDialogues: clampStr(d.exampleDialogues, 8000),
        tags: Array.isArray(d.tags)
          ? d.tags.filter((t): t is string => typeof t === "string").slice(0, 15)
          : [],
        customRules: clampStr(d.customRules, 6000),
        sideCharacters: parseSideCharactersJson(d.sideCharactersJson),
        sideCharacterAvatars: parseSideCharacterAvatarsJson(
          d.sideCharacterAvatarsJson
        ),
        ownerId: clampStr(d.ownerId, 128),
        isPublic: d.isPublic === true,
        avatarType:
          d.avatarType === "BASE64" || d.avatarType === "DRAWABLE"
            ? d.avatarType
            : "INITIALS",
        avatarValue: clampStr(d.avatarValue, 350000),
        avatarColorHex: clampStr(d.avatarColorHex, 16, "#8E8E93"),
        createdAt: toMillis(d.createdAt ?? d.$createdAt),
        updatedAt: toMillis(d.updatedAt ?? d.$updatedAt),
      }));
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      return list;
    },
    onData,
    onError
  );
}

export function subscribePersonas(
  uid: string,
  onData: (personas: UserPersona[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.personas,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.personas, [
        Query.equal("userId", uid),
      ]);
      const list: UserPersona[] = rows.map((d) => ({
        id: d.$id,
        name: clampStr(d.name, 80, "User"),
        description: clampStr(d.description, 3000),
        createdAt: toMillis(d.createdAt ?? d.$createdAt),
        updatedAt: toMillis(d.updatedAt ?? d.$updatedAt),
      }));
      list.sort((a, b) => a.createdAt - b.createdAt);
      return list;
    },
    onData,
    onError
  );
}

export function subscribeChats(
  uid: string,
  onData: (chats: ChatSession[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.chats,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.chats, [
        Query.equal("userId", uid),
      ]);
      const list: ChatSession[] = rows.map((d) => {
        const styleOverride: StyleOverride =
          d.styleOverride === "GROUNDED_MODERN" ||
          d.styleOverride === "CINEMATIC" ||
          d.styleOverride === "CUSTOM"
            ? d.styleOverride
            : "INHERIT";

        return {
          id: d.$id,
          characterId: clampStr(d.characterId, 128),
          characterName: clampStr(d.characterName, 120, "Character"),
          title: clampStr(d.title, 160, "New Chat"),
          memorySummary: clampStr(d.memorySummary, 12000),
          summaryUpToOrder:
            d.summaryUpToOrder === null || d.summaryUpToOrder === undefined
              ? -1
              : clampInt(Number(d.summaryUpToOrder), -1, 1000000, -1),
          authorsNote: clampStr(d.authorsNote, 2000),
          liveState: clampStr(d.liveState, 4000),
          sideCharacterAvatars: parseSideCharacterAvatarsJson(
            d.sideCharacterAvatarsJson
          ),
          styleOverride,
          useSamplerOverride: Boolean(d.useSamplerOverride),
          temperatureOverride: clampNum(
            Number(d.temperatureOverride),
            0,
            2.5,
            DEFAULT_SAMPLERS.temperature
          ),
          topPOverride: clampNum(
            Number(d.topPOverride),
            0,
            1,
            DEFAULT_SAMPLERS.topP
          ),
          minPOverride: clampNum(
            Number(d.minPOverride),
            0,
            1,
            DEFAULT_SAMPLERS.minP
          ),
          repetitionPenaltyOverride: clampNum(
            Number(d.repetitionPenaltyOverride),
            0.8,
            2.0,
            DEFAULT_SAMPLERS.repetitionPenalty
          ),
          maxTokensOverride: clampInt(
            Number(d.maxTokensOverride),
            16,
            16384,
            DEFAULT_SAMPLERS.maxTokens
          ),
          lastMessagePreview: clampStr(d.lastMessagePreview, 300),
          createdAt: toMillis(d.createdAt ?? d.$createdAt),
          updatedAt: toMillis(d.updatedAt ?? d.$updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      return list;
    },
    onData,
    onError
  );
}

function mapRawMessage(d: RawRow): ChatMessage {
  const swipes = parseSwipesJson(d.swipesJson ?? d.swipes);
  const activeSwipeIndex = clampInt(
    Number(d.activeSwipeIndex),
    0,
    Math.max(0, swipes.length - 1),
    0
  );
  return {
    id: d.$id,
    role: d.role === "USER" ? "USER" : "ASSISTANT",
    swipes,
    activeSwipeIndex,
    orderIndex: clampInt(Number(d.orderIndex), 0, 1000000, 0),
    createdAt: toMillis(d.createdAt ?? d.$createdAt),
    updatedAt: toMillis(d.updatedAt ?? d.$updatedAt),
  };
}

export async function fetchMessagePage(
  uid: string,
  chatId: string,
  opts?: { limit?: number; beforeOrderIndex?: number }
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  const db = requireTablesDB();
  const limit = clampInt(opts?.limit ?? 50, 1, 100, 50);
  const queries = [
    Query.equal("userId", uid),
    Query.equal("chatId", chatId),
  ];
  if (opts?.beforeOrderIndex !== undefined) {
    queries.push(Query.lessThan("orderIndex", opts.beforeOrderIndex));
  }
  queries.push(Query.orderDesc("orderIndex"), Query.limit(limit + 1));

  const res = await db.listRows<RawRow>({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.messages,
    queries,
  });

  const hasMore = res.rows.length > limit;
  const slice = hasMore ? res.rows.slice(0, limit) : res.rows;
  const messages = slice
    .map(mapRawMessage)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);

  return { messages, hasMore };
}

export async function fetchMessagesUpToOrder(
  uid: string,
  chatId: string,
  maxOrderIndex: number
): Promise<ChatMessage[]> {
  const rows = await listAllRows(APPWRITE_TABLES.messages, [
    Query.equal("userId", uid),
    Query.equal("chatId", chatId),
    Query.lessThanEqual("orderIndex", maxOrderIndex),
    Query.orderAsc("orderIndex"),
  ]);
  return rows
    .map(mapRawMessage)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
}

export function subscribeMessageRealtime(
  uid: string,
  chatId: string,
  handlers: {
    onUpsert: (msg: ChatMessage) => void;
    onDelete: (messageId: string) => void;
    onError?: (err: Error) => void;
  }
): () => void {
  let disposed = false;
  let activeSub: { unsubscribe: () => Promise<void> } | null = null;
  const realtime = getAppwriteRealtime();
  if (!realtime) return () => {};

  const channel = Channel.tablesdb(APPWRITE_DATABASE_ID)
    .table(APPWRITE_TABLES.messages)
    .row();

  void realtime
    .subscribe(channel, (res) => {
      if (disposed) return;
      const payload = res.payload as RawRow | undefined;
      if (!payload || !payload.$id) return;
      if (payload.chatId !== chatId || payload.userId !== uid) return;

      const events = Array.isArray(res.events) ? res.events : [];
      const isDelete = events.some((ev) => ev.endsWith(".delete"));
      if (isDelete) {
        handlers.onDelete(payload.$id);
      } else {
        handlers.onUpsert(mapRawMessage(payload));
      }
    })
    .then((sub) => {
      if (disposed) {
        void sub.unsubscribe().catch(() => {});
      } else {
        activeSub = sub;
      }
    })
    .catch((err) => {
      if (!disposed) {
        handlers.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    });

  return () => {
    disposed = true;
    if (activeSub) {
      const sub = activeSub;
      activeSub = null;
      void sub.unsubscribe().catch(() => {});
    }
  };
}

export function subscribeMessages(
  uid: string,
  chatId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.messages,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.messages, [
        Query.equal("userId", uid),
        Query.equal("chatId", chatId),
        Query.orderAsc("orderIndex"),
      ]);
      const list: ChatMessage[] = rows.map(mapRawMessage);
      list.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
      return list;
    },
    onData,
    onError
  );
}

export function subscribeChatMemories(
  uid: string,
  chatId: string,
  onData: (memories: ChatMemory[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeTable(
    APPWRITE_TABLES.memories,
    async () => {
      const rows = await listAllRows(APPWRITE_TABLES.memories, [
        Query.equal("userId", uid),
        Query.equal("chatId", chatId),
      ]);
      const list: ChatMemory[] = rows.map((d) => ({
        id: d.$id,
        text: clampStr(d.text, 240),
        source: d.source === "AI" ? "AI" : "USER",
        createdAt: toMillis(d.createdAt ?? d.$createdAt),
      }));
      list.sort((a, b) => a.createdAt - b.createdAt);
      return list;
    },
    onData,
    onError
  );
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export async function upsertUserSettings(
  uid: string,
  settingId: string,
  patch: Partial<Omit<UserSettings, "id" | "createdAt" | "updatedAt">>,
  isNew: boolean
): Promise<void> {
  const db = requireTablesDB();
  const rowId =
    settingId === "default" ? defaultSettingRowId(uid) : settingId;
  const now = Date.now();

  if (isNew) {
    try {
      await db.createRow({
        databaseId: APPWRITE_DATABASE_ID,
        tableId: APPWRITE_TABLES.settings,
        rowId,
        data: {
          userId: uid,
          activePresetId: clampStr(patch.activePresetId, 128),
          writingStyle: patch.writingStyle ?? "GROUNDED_MODERN",
          customSystemPrompt: clampStr(patch.customSystemPrompt, 8000),
          activePersonaId: clampStr(patch.activePersonaId, 128),
          startersSeeded: Boolean(patch.startersSeeded),
          createdAt: now,
          updatedAt: now,
        },
        permissions: userRowPermissions(uid),
      });
      notifyTable(APPWRITE_TABLES.settings);
      return;
    } catch (err) {
      if (!(err instanceof AppwriteException && err.code === 409)) {
        throw err;
      }
    }
  }

  const updatePayload: Record<string, unknown> = {
    updatedAt: now,
  };
  if (patch.activePresetId !== undefined) {
    updatePayload.activePresetId = clampStr(patch.activePresetId, 128);
  }
  if (patch.writingStyle !== undefined) {
    updatePayload.writingStyle = patch.writingStyle;
  }
  if (patch.customSystemPrompt !== undefined) {
    updatePayload.customSystemPrompt = clampStr(patch.customSystemPrompt, 8000);
  }
  if (patch.activePersonaId !== undefined) {
    updatePayload.activePersonaId = clampStr(patch.activePersonaId, 128);
  }
  if (patch.startersSeeded !== undefined) {
    updatePayload.startersSeeded = Boolean(patch.startersSeeded);
  }

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.settings,
    rowId,
    data: updatePayload,
  });
  notifyTable(APPWRITE_TABLES.settings);
}

export async function createDefaultPreset(uid: string): Promise<string> {
  const db = requireTablesDB();
  const id = defaultPresetRowId(uid);
  const now = Date.now();
  try {
    await db.createRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.presets,
      rowId: id,
      data: {
        userId: uid,
        name: "DeepSeek V3.2 (OpenRouter)",
        baseUrl: LLM_CONFIG.baseUrl,
        apiKey: LLM_CONFIG.apiKey,
        modelId: LLM_CONFIG.modelId,
        temperature: DEFAULT_SAMPLERS.temperature,
        minP: DEFAULT_SAMPLERS.minP,
        topP: DEFAULT_SAMPLERS.topP,
        repetitionPenalty: DEFAULT_SAMPLERS.repetitionPenalty,
        maxTokens: DEFAULT_SAMPLERS.maxTokens,
        contextLimit: DEFAULT_SAMPLERS.contextLimit,
        createdAt: now,
        updatedAt: now,
      },
      permissions: userRowPermissions(uid),
    });
    notifyTable(APPWRITE_TABLES.presets);
  } catch (err) {
    if (!(err instanceof AppwriteException && err.code === 409)) {
      throw err;
    }
  }
  return id;
}

export async function updatePresetSamplers(
  _uid: string,
  presetId: string,
  patch: Partial<
    Pick<
      ApiPreset,
      | "name"
      | "temperature"
      | "minP"
      | "topP"
      | "repetitionPenalty"
      | "maxTokens"
      | "contextLimit"
    >
  >
): Promise<void> {
  const db = requireTablesDB();
  const updatePayload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (patch.name !== undefined) {
    updatePayload.name = clampStr(patch.name.trim() || "Preset", 80);
  }
  if (patch.temperature !== undefined) {
    updatePayload.temperature = clampNum(patch.temperature, 0, 2.5, 0.8);
  }
  if (patch.minP !== undefined) {
    updatePayload.minP = clampNum(patch.minP, 0, 1, 0.05);
  }
  if (patch.topP !== undefined) {
    updatePayload.topP = clampNum(patch.topP, 0, 1, 0.9);
  }
  if (patch.repetitionPenalty !== undefined) {
    updatePayload.repetitionPenalty = clampNum(patch.repetitionPenalty, 0.8, 2.0, 1.05);
  }
  if (patch.maxTokens !== undefined) {
    updatePayload.maxTokens = clampInt(patch.maxTokens, 16, 16384, 512);
  }
  if (patch.contextLimit !== undefined) {
    updatePayload.contextLimit = clampInt(
      patch.contextLimit,
      512,
      262144,
      DEFAULT_SAMPLERS.contextLimit
    );
  }

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.presets,
    rowId: presetId,
    data: updatePayload,
  });
  notifyTable(APPWRITE_TABLES.presets);
}

export async function saveCharacterCard(
  input: CharacterCardInput,
  existingId?: string,
  ownerUid?: string
): Promise<string> {
  const db = requireTablesDB();
  const id = existingId || generateDocId();
  const now = Date.now();

  const sanitizedTags = (input.tags ?? [])
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 15);

  const coreFields = {
    cardType: input.cardType === "SCENARIO" ? "SCENARIO" : "CHARACTER",
    name: clampStr(input.name.trim() || "Untitled Card", 120),
    tagline: clampStr(input.tagline, 280),
    personality: clampStr(input.personality, 6000),
    backstory: clampStr(input.backstory, 8000),
    appearance: clampStr(input.appearance, 3000),
    scenario: clampStr(input.scenario, 6000),
    firstMessage: clampStr(input.firstMessage, 8000),
    exampleDialogues: clampStr(input.exampleDialogues, 8000),
    tags: sanitizedTags,
    customRules: clampStr(input.customRules, 6000),
    sideCharactersJson: (() => {
      const cleaned = normalizeNpcProfiles(input.sideCharacters ?? [], 6);
      return cleaned.length > 0 ? clampStr(JSON.stringify(cleaned), 4000) : "";
    })(),
    sideCharacterAvatarsJson: (() => {
      const avs = input.sideCharacterAvatars;
      if (!avs || Object.keys(avs).length === 0) return "";
      const safe = parseSideCharacterAvatarsJson(JSON.stringify(avs));
      return Object.keys(safe).length > 0 ? JSON.stringify(safe) : "";
    })(),
    avatarType:
      input.avatarType === "BASE64" || input.avatarType === "DRAWABLE"
        ? input.avatarType
        : "INITIALS",
    avatarValue: clampStr(input.avatarValue, 350000),
    avatarColorHex: clampStr(input.avatarColorHex || "#8E8E93", 16),
    ...(input.isPublic !== undefined ? { isPublic: Boolean(input.isPublic) } : {}),
    updatedAt: now,
  };

  if (existingId) {
    await db.updateRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.characters,
      rowId: id,
      data: coreFields,
    });
  } else {
    await db.createRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.characters,
      rowId: id,
      data: {
        ...coreFields,
        ownerId: clampStr(input.ownerId ?? ownerUid ?? "", 128),
        isPublic: Boolean(input.isPublic ?? false),
        createdAt: now,
      },
    });
  }
  notifyTable(APPWRITE_TABLES.characters);
  return id;
}

export async function deleteCharacterCard(characterId: string): Promise<void> {
  const db = requireTablesDB();
  await db.deleteRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.characters,
    rowId: characterId,
  });
  notifyTable(APPWRITE_TABLES.characters);
}

export async function migrateUserCharactersToGlobal(_uid: string): Promise<number> {
  void _uid;
  return 0;
}

export async function savePersona(
  uid: string,
  input: { name: string; description: string },
  existingId?: string
): Promise<string> {
  const db = requireTablesDB();
  const id = existingId || generateDocId();
  const now = Date.now();
  const fields = {
    userId: uid,
    name: clampStr(input.name.trim() || "User", 80),
    description: clampStr(input.description, 3000),
    updatedAt: now,
  };

  if (existingId) {
    await db.updateRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.personas,
      rowId: id,
      data: fields,
    });
  } else {
    await db.createRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.personas,
      rowId: id,
      data: {
        ...fields,
        createdAt: now,
      },
      permissions: userRowPermissions(uid),
    });
  }
  notifyTable(APPWRITE_TABLES.personas);
  return id;
}

export async function deletePersona(_uid: string, personaId: string): Promise<void> {
  const db = requireTablesDB();
  await db.deleteRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.personas,
    rowId: personaId,
  });
  notifyTable(APPWRITE_TABLES.personas);
}

export async function createChatSession(
  uid: string,
  character: CharacterCard,
  initialGreeting?: string,
  title?: string
): Promise<string> {
  const db = requireTablesDB();
  const chatId = generateDocId();
  const greeting = initialGreeting?.trim() ?? "";
  const now = Date.now();

  const initialSideChars = normalizeNpcProfiles(
    character.sideCharacters ?? [],
    6
  );
  const initialLiveState =
    initialSideChars.length > 0
      ? serializeLiveMindState({
          ...EMPTY_LIVE_MIND_STATE,
          characters: initialSideChars,
          updatedAt: now,
        })
      : "";

  const initialSideAvatars = parseSideCharacterAvatarsJson(
    character.sideCharacterAvatars
      ? JSON.stringify(character.sideCharacterAvatars)
      : ""
  );

  await db.createRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.chats,
    rowId: chatId,
    data: {
      userId: uid,
      characterId: character.id,
      characterName: clampStr(character.name || "Character", 120),
      title: clampStr(title?.trim() || `${character.name} Session`, 160),
      memorySummary: "",
      summaryUpToOrder: -1,
      authorsNote: "",
      liveState: initialLiveState,
      sideCharacterAvatarsJson:
        Object.keys(initialSideAvatars).length > 0
          ? JSON.stringify(initialSideAvatars)
          : "",
      styleOverride: "INHERIT",
      useSamplerOverride: false,
      temperatureOverride: DEFAULT_SAMPLERS.temperature,
      topPOverride: DEFAULT_SAMPLERS.topP,
      minPOverride: DEFAULT_SAMPLERS.minP,
      repetitionPenaltyOverride: DEFAULT_SAMPLERS.repetitionPenalty,
      maxTokensOverride: DEFAULT_SAMPLERS.maxTokens,
      lastMessagePreview: clampStr(greeting, 300),
      createdAt: now,
      updatedAt: now,
    },
    permissions: userRowPermissions(uid),
  });

  if (greeting) {
    await db.createRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.messages,
      rowId: generateDocId(),
      data: {
        userId: uid,
        chatId,
        role: "ASSISTANT",
        swipesJson: JSON.stringify([greeting]),
        activeSwipeIndex: 0,
        orderIndex: 0,
        createdAt: now,
        updatedAt: now,
      },
      permissions: userRowPermissions(uid),
    });
    notifyTable(APPWRITE_TABLES.messages);
  }

  notifyTable(APPWRITE_TABLES.chats);
  return chatId;
}

export async function updateChatMetadata(
  _uid: string,
  chatId: string,
  patch: { title?: string; characterName?: string; lastMessagePreview?: string }
): Promise<void> {
  const db = requireTablesDB();
  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (patch.title !== undefined) {
    payload.title = clampStr(patch.title.trim() || "Untitled Chat", 160);
  }
  if (patch.characterName !== undefined) {
    payload.characterName = clampStr(patch.characterName.trim() || "Character", 120);
  }
  if (patch.lastMessagePreview !== undefined) {
    payload.lastMessagePreview = clampStr(patch.lastMessagePreview, 300);
  }

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.chats,
    rowId: chatId,
    data: payload,
  });
  notifyTable(APPWRITE_TABLES.chats);
}

export async function updateChatMemory(
  _uid: string,
  chatId: string,
  patch: {
    memorySummary?: string;
    summaryUpToOrder?: number;
    authorsNote?: string;
    liveState?: string;
    sideCharacterAvatars?: SideCharacterAvatarMap;
  }
): Promise<void> {
  const db = requireTablesDB();
  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (patch.memorySummary !== undefined) {
    const cleanSummary = clampStr(patch.memorySummary, 12000);
    payload.memorySummary = cleanSummary;
    if (!cleanSummary.trim() && patch.summaryUpToOrder === undefined) {
      payload.summaryUpToOrder = -1;
    }
  }
  if (patch.summaryUpToOrder !== undefined) {
    payload.summaryUpToOrder = clampInt(patch.summaryUpToOrder, -1, 1000000, -1);
  }
  if (patch.authorsNote !== undefined) {
    payload.authorsNote = clampStr(patch.authorsNote, 2000);
  }
  if (patch.liveState !== undefined) {
    payload.liveState = clampStr(patch.liveState, 4000);
  }
  if (patch.sideCharacterAvatars !== undefined) {
    const safe = parseSideCharacterAvatarsJson(
      JSON.stringify(patch.sideCharacterAvatars)
    );
    payload.sideCharacterAvatarsJson =
      Object.keys(safe).length > 0 ? JSON.stringify(safe) : "";
  }

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.chats,
    rowId: chatId,
    data: payload,
  });
  notifyTable(APPWRITE_TABLES.chats);
}

export async function updateChatOverrides(
  _uid: string,
  chatId: string,
  patch: Partial<{
    styleOverride: StyleOverride;
    useSamplerOverride: boolean;
    temperatureOverride: number;
    topPOverride: number;
    minPOverride: number;
    repetitionPenaltyOverride: number;
    maxTokensOverride: number;
  }>
): Promise<void> {
  const db = requireTablesDB();
  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (patch.styleOverride !== undefined) {
    payload.styleOverride = patch.styleOverride;
  }
  if (patch.useSamplerOverride !== undefined) {
    payload.useSamplerOverride = Boolean(patch.useSamplerOverride);
  }
  if (patch.temperatureOverride !== undefined) {
    payload.temperatureOverride = clampNum(patch.temperatureOverride, 0, 2.5, 0.8);
  }
  if (patch.topPOverride !== undefined) {
    payload.topPOverride = clampNum(patch.topPOverride, 0, 1, 0.9);
  }
  if (patch.minPOverride !== undefined) {
    payload.minPOverride = clampNum(patch.minPOverride, 0, 1, 0.05);
  }
  if (patch.repetitionPenaltyOverride !== undefined) {
    payload.repetitionPenaltyOverride = clampNum(
      patch.repetitionPenaltyOverride,
      0.8,
      2.0,
      1.05
    );
  }
  if (patch.maxTokensOverride !== undefined) {
    payload.maxTokensOverride = clampInt(patch.maxTokensOverride, 16, 16384, 512);
  }

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.chats,
    rowId: chatId,
    data: payload,
  });
  notifyTable(APPWRITE_TABLES.chats);
}

async function runInChunks<T>(
  items: T[],
  chunkSize: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += chunkSize) {
    await Promise.all(items.slice(i, i + chunkSize).map(fn));
  }
}

export async function deleteChatSessions(
  _uid: string,
  chatIds: string[]
): Promise<void> {
  if (chatIds.length === 0) return;
  const jwt = await getAppwriteJwt();
  const res = await fetch("/api/chats/delete", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify({ chatIds }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      typeof err?.error === "string"
        ? err.error
        : `Failed to delete chat (${res.status})`
    );
  }

  notifyTable(APPWRITE_TABLES.chats);
}

export async function deleteChatSession(uid: string, chatId: string): Promise<void> {
  await deleteChatSessions(uid, [chatId]);
}

export async function addChatMemory(
  uid: string,
  chatId: string,
  text: string,
  source: MemorySource
): Promise<string | null> {
  const clean = text.replace(/\r?\n/g, " ").trim().slice(0, 240);
  if (!clean) return null;
  const db = requireTablesDB();
  const id = generateDocId();

  await db.createRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.memories,
    rowId: id,
    data: {
      userId: uid,
      chatId,
      text: clean,
      source,
      createdAt: Date.now(),
    },
    permissions: userRowPermissions(uid),
  });
  notifyTable(APPWRITE_TABLES.memories);
  return id;
}

export async function addChatMemoriesBatch(
  uid: string,
  chatId: string,
  items: Array<{ text: string; source: MemorySource }>,
  existing: ChatMemory[]
): Promise<number> {
  const db = requireTablesDB();
  const seen = new Set(existing.map((m) => m.text.trim().toLowerCase()));
  const toInsert: Array<{ text: string; source: MemorySource }> = [];

  for (const item of items) {
    const clean = item.text.replace(/\r?\n/g, " ").trim().slice(0, 240);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      toInsert.push({ text: clean, source: item.source });
    }
  }

  if (toInsert.length === 0) return 0;

  const baseNow = Date.now();
  await runInChunks(
    toInsert.map((item, idx) => ({ item, idx })),
    10,
    async ({ item, idx }) => {
      await db.createRow({
        databaseId: APPWRITE_DATABASE_ID,
        tableId: APPWRITE_TABLES.memories,
        rowId: generateDocId(),
        data: {
          userId: uid,
          chatId,
          text: item.text,
          source: item.source,
          createdAt: baseNow + idx,
        },
        permissions: userRowPermissions(uid),
      });
    }
  );

  notifyTable(APPWRITE_TABLES.memories);
  return toInsert.length;
}

export async function deleteChatMemory(
  _uid: string,
  _chatId: string,
  memoryId: string
): Promise<void> {
  const db = requireTablesDB();
  await db.deleteRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.memories,
    rowId: memoryId,
  });
  notifyTable(APPWRITE_TABLES.memories);
}

export async function applyMemorySyncBatch(
  uid: string,
  chatId: string,
  input: {
    liveState?: string;
    pinnedAdd: string[];
    pinnedReplace: Array<{ id: string; text: string }>;
    existingMemories: ChatMemory[];
  }
): Promise<{ addedCount: number; replacedCount: number }> {
  const db = requireTablesDB();
  let updatedChat = false;
  let updatedMemories = false;

  if (input.liveState !== undefined) {
    await db.updateRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.chats,
      rowId: chatId,
      data: {
        liveState: clampStr(input.liveState, 4000),
        updatedAt: Date.now(),
      },
    });
    updatedChat = true;
  }

  const byId = new Map(input.existingMemories.map((m) => [m.id, m]));
  const replacedIds = new Set<string>();
  const finalTexts = new Set<string>();
  const replaceOps: Array<{ id: string; text: string }> = [];

  for (const item of input.pinnedReplace) {
    const existing = byId.get(item.id);
    if (!existing || existing.source !== "AI" || replacedIds.has(item.id)) {
      continue;
    }
    const clean = item.text.replace(/\r?\n/g, " ").trim().slice(0, 240);
    if (!clean || clean === existing.text.trim()) {
      continue;
    }
    replacedIds.add(item.id);
    finalTexts.add(clean.toLowerCase());
    replaceOps.push({ id: item.id, text: clean });
  }

  for (const m of input.existingMemories) {
    if (!replacedIds.has(m.id)) {
      finalTexts.add(m.text.trim().toLowerCase());
    }
  }

  const addTexts: string[] = [];
  for (const raw of input.pinnedAdd) {
    const clean = raw.replace(/\r?\n/g, " ").trim().slice(0, 240);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (finalTexts.has(key)) continue;
    finalTexts.add(key);
    addTexts.push(clean);
  }

  if (replaceOps.length > 0) {
    await runInChunks(replaceOps, 10, async (op) => {
      await db.updateRow({
        databaseId: APPWRITE_DATABASE_ID,
        tableId: APPWRITE_TABLES.memories,
        rowId: op.id,
        data: { text: op.text },
      });
    });
    updatedMemories = true;
  }

  if (addTexts.length > 0) {
    const baseNow = Date.now();
    await runInChunks(
      addTexts.map((text, idx) => ({ text, idx })),
      10,
      async ({ text, idx }) => {
        await db.createRow({
          databaseId: APPWRITE_DATABASE_ID,
          tableId: APPWRITE_TABLES.memories,
          rowId: generateDocId(),
          data: {
            userId: uid,
            chatId,
            text,
            source: "AI",
            createdAt: baseNow + idx,
          },
          permissions: userRowPermissions(uid),
        });
      }
    );
    updatedMemories = true;
  }

  if (updatedChat) notifyTable(APPWRITE_TABLES.chats);
  if (updatedMemories) notifyTable(APPWRITE_TABLES.memories);

  return {
    addedCount: addTexts.length,
    replacedCount: replaceOps.length,
  };
}

export async function appendMessage(
  uid: string,
  chatId: string,
  input: {
    id?: string;
    role: MessageRole;
    content: string;
    orderIndex: number;
    timestamp?: number;
  }
): Promise<string> {
  const db = requireTablesDB();
  const msgId = input.id || generateDocId();
  const cleanContent = input.content || " ";
  const now = input.timestamp ?? Date.now();

  await db.createRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.messages,
    rowId: msgId,
    data: {
      userId: uid,
      chatId,
      role: input.role,
      swipesJson: JSON.stringify([cleanContent]),
      activeSwipeIndex: 0,
      orderIndex: Math.max(0, Math.round(input.orderIndex)),
      createdAt: now,
      updatedAt: now,
    },
    permissions: userRowPermissions(uid),
  });

  await updateChatMetadata(uid, chatId, {
    lastMessagePreview: cleanContent.trim().slice(0, 300),
  });

  return msgId;
}

export async function updateMessageSwipes(
  uid: string,
  chatId: string,
  messageId: string,
  swipes: string[],
  activeSwipeIndex: number,
  previewForChat?: string,
  updatedAt?: number
): Promise<void> {
  const db = requireTablesDB();
  const safeSwipes =
    swipes.length > 0 ? swipes.slice(-30).map((s) => s || " ") : [" "];
  const safeIndex = clampInt(
    activeSwipeIndex,
    0,
    Math.max(0, safeSwipes.length - 1),
    0
  );

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.messages,
    rowId: messageId,
    data: {
      swipesJson: JSON.stringify(safeSwipes),
      activeSwipeIndex: safeIndex,
      updatedAt: updatedAt ?? Date.now(),
    },
  });

  if (previewForChat !== undefined) {
    await updateChatMetadata(uid, chatId, {
      lastMessagePreview: previewForChat.trim().slice(0, 300),
    });
  }
}

export async function updateMessageActiveSwipe(
  uid: string,
  chatId: string,
  messageId: string,
  activeSwipeIndex: number,
  swipeCount: number,
  previewForChat?: string,
  updatedAt?: number
): Promise<void> {
  const db = requireTablesDB();
  const safeIndex = clampInt(
    activeSwipeIndex,
    0,
    Math.max(0, swipeCount - 1),
    0
  );

  await db.updateRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.messages,
    rowId: messageId,
    data: {
      activeSwipeIndex: safeIndex,
      updatedAt: updatedAt ?? Date.now(),
    },
  });

  if (previewForChat !== undefined) {
    await updateChatMetadata(uid, chatId, {
      lastMessagePreview: previewForChat.trim().slice(0, 300),
    });
  }
}

export async function deleteMessagesFromOrder(
  uid: string,
  chatId: string,
  messages: ChatMessage[],
  fromOrderIndex: number
): Promise<void> {
  const db = requireTablesDB();
  const toDelete = messages.filter((m) => m.orderIndex >= fromOrderIndex);
  const remaining = messages.filter((m) => m.orderIndex < fromOrderIndex);

  await runInChunks(toDelete, 10, async (m) => {
    await db.deleteRow({
      databaseId: APPWRITE_DATABASE_ID,
      tableId: APPWRITE_TABLES.messages,
      rowId: m.id,
    });
  });

  const last = remaining[remaining.length - 1];
  const preview = last ? last.swipes[last.activeSwipeIndex] ?? "" : "";
  await updateChatMetadata(uid, chatId, {
    lastMessagePreview: preview.trim().slice(0, 300),
  });
}

export async function deleteSingleMessage(
  uid: string,
  chatId: string,
  messages: ChatMessage[],
  messageId: string
): Promise<void> {
  const db = requireTablesDB();
  await db.deleteRow({
    databaseId: APPWRITE_DATABASE_ID,
    tableId: APPWRITE_TABLES.messages,
    rowId: messageId,
  });

  const remaining = messages.filter((m) => m.id !== messageId);
  const last = remaining[remaining.length - 1];
  const preview = last ? last.swipes[last.activeSwipeIndex] ?? "" : "";
  await updateChatMetadata(uid, chatId, {
    lastMessagePreview: preview.trim().slice(0, 300),
  });
}

export async function forkChatFromMessage(
  _uid: string,
  sourceChat: ChatSession,
  messagesUpToTarget: ChatMessage[],
  _pinnedMemories: ChatMemory[],
  maxOrderIndexOverride?: number
): Promise<string> {
  const last = messagesUpToTarget[messagesUpToTarget.length - 1];
  const maxOrderIndex =
    typeof maxOrderIndexOverride === "number"
      ? maxOrderIndexOverride
      : last
        ? last.orderIndex
        : 0;

  const jwt = await getAppwriteJwt();
  const res = await fetch("/api/chats/fork", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify({
      sourceChatId: sourceChat.id,
      maxOrderIndex,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.newChatId !== "string") {
    throw new Error(
      typeof data?.error === "string"
        ? data.error
        : `Failed to fork chat (${res.status})`
    );
  }

  notifyTable(APPWRITE_TABLES.chats);
  return data.newChatId;
}
