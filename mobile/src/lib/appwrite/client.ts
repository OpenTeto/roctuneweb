/**
 * React Native port of web `src/lib/appwrite/client.ts`.
 *
 * The Appwrite JS SDK v30 is browser-oriented: it keeps the session in cookies
 * and, when it detects no usable cookie, falls back to a `cookieFallback` JSON
 * blob in `window.localStorage` sent through the `X-Fallback-Cookies` header.
 * React Native has no cookie jar or `window.localStorage`.
 *
 * We bridge that gap with a tiny synchronous `localStorage` shim installed on
 * `globalThis.window` *before* the SDK is used, backed by an in-memory map that
 * is hydrated from `expo-secure-store` at app start and persisted on every
 * write. Result: the exact same session/cookie flow as web, stored securely.
 */

import {
  Account,
  AppwriteException,
  Client,
  Realtime,
  TablesDB,
} from "appwrite";
import { fetch as expoFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { APPWRITE_DATABASE_ID, APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, apiUrl, isAppwriteConfigured } from "../../config";
import { APPWRITE_TABLES } from "./tables";

export { APPWRITE_TABLES };
export { APPWRITE_DATABASE_ID };

export interface AppUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
  provider: "anonymous" | "google" | "email";
}

const COOKIE_FALLBACK_KEY = "cookieFallback";
const SECURE_STORE_KEY = "norys.appwrite.session";
// expo-secure-store recommends values under ~2 KB on iOS; Appwrite's cookie
// fallback blob is small today, but chunking keeps us safe if it grows.
const SECURE_CHUNK_SIZE = 1500;

async function writeSecureSnapshot(snapshot: string): Promise<void> {
  if (!snapshot) {
    const oldCount = Number((await SecureStore.getItemAsync(`${SECURE_STORE_KEY}.count`)) ?? "0");
    for (let i = 0; i < oldCount; i += 1) {
      await SecureStore.deleteItemAsync(`${SECURE_STORE_KEY}.${i}`);
    }
    await SecureStore.deleteItemAsync(`${SECURE_STORE_KEY}.count`);
    await SecureStore.deleteItemAsync(SECURE_STORE_KEY);
    return;
  }
  if (snapshot.length <= SECURE_CHUNK_SIZE) {
    await SecureStore.setItemAsync(SECURE_STORE_KEY, snapshot);
    return;
  }
  await SecureStore.deleteItemAsync(SECURE_STORE_KEY);
  const chunks = Math.ceil(snapshot.length / SECURE_CHUNK_SIZE);
  for (let i = 0; i < chunks; i += 1) {
    await SecureStore.setItemAsync(
      `${SECURE_STORE_KEY}.${i}`,
      snapshot.slice(i * SECURE_CHUNK_SIZE, (i + 1) * SECURE_CHUNK_SIZE)
    );
  }
  await SecureStore.setItemAsync(`${SECURE_STORE_KEY}.count`, String(chunks));
}

async function readSecureSnapshot(): Promise<string> {
  const chunkCount = Number((await SecureStore.getItemAsync(`${SECURE_STORE_KEY}.count`)) ?? "0");
  if (chunkCount > 0) {
    const parts: string[] = [];
    for (let i = 0; i < chunkCount; i += 1) {
      const part = await SecureStore.getItemAsync(`${SECURE_STORE_KEY}.${i}`);
      if (part === null) return "";
      parts.push(part);
    }
    return parts.join("");
  }
  return (await SecureStore.getItemAsync(SECURE_STORE_KEY)) ?? "";
}

// ---------------------------------------------------------------------------
// localStorage shim (installed once, before any SDK call)
// ---------------------------------------------------------------------------

type StorageShim = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  key(index: number): string | null;
  readonly length: number;
};

const memoryStore = new Map<string, string>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const snapshot = memoryStore.get(COOKIE_FALLBACK_KEY) ?? "";
    void writeSecureSnapshot(snapshot).catch(() => {
      // Persistence is best-effort; the live session still works in memory.
    });
  }, 60);
}

const localStorageShim: StorageShim = {
  getItem(key: string): string | null {
    return memoryStore.has(key) ? (memoryStore.get(key) as string) : null;
  },
  setItem(key: string, value: string): void {
    memoryStore.set(key, String(value));
    schedulePersist();
  },
  removeItem(key: string): void {
    memoryStore.delete(key);
    schedulePersist();
  },
  clear(): void {
    memoryStore.clear();
    schedulePersist();
  },
  key(index: number): string | null {
    return Array.from(memoryStore.keys())[index] ?? null;
  },
  get length(): number {
    return memoryStore.size;
  },
};

let shimInstalled = false;

function installStorageShim(): void {
  if (shimInstalled) return;
  shimInstalled = true;
  const g = globalThis as unknown as {
    window?: { localStorage?: StorageShim };
    localStorage?: StorageShim;
  };
  if (!g.window) {
    g.window = {};
  }
  if (!g.window.localStorage) {
    g.window.localStorage = localStorageShim;
  }
  if (!g.localStorage) {
    g.localStorage = localStorageShim;
  }
}

// ---------------------------------------------------------------------------
// Session hydration
// ---------------------------------------------------------------------------

let storageHydrated = false;

/**
 * Loads the persisted Appwrite session cookie into memory. Must be awaited once
 * at app start (before `fetchCurrentAppUser`) so the SDK immediately sends the
 * stored `X-Fallback-Cookies` header on its first request.
 */
export async function hydrateAppwriteStorage(): Promise<void> {
  installStorageShim();
  if (storageHydrated) return;
  storageHydrated = true;
  try {
    const saved = await readSecureSnapshot();
    if (saved && saved.trim()) {
      memoryStore.set(COOKIE_FALLBACK_KEY, saved);
    }
  } catch {
    // A corrupt/missing snapshot simply means no previous session.
  }
}

/** True once the persisted session has been read from secure storage. */
export function isStorageHydrated(): boolean {
  return storageHydrated;
}

/** Clears the persisted session cookie (used after sign-out / account switch). */
export async function clearPersistedAppwriteSession(): Promise<void> {
  memoryStore.delete(COOKIE_FALLBACK_KEY);
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    await writeSecureSnapshot("");
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// SDK singletons
// ---------------------------------------------------------------------------

let cachedClient: Client | null = null;
let cachedAccount: Account | null = null;
let cachedTablesDB: TablesDB | null = null;
let cachedRealtime: Realtime | null = null;

export function getAppwriteClient(): Client | null {
  if (!isAppwriteConfigured()) return null;
  installStorageShim();
  if (!cachedClient) {
    cachedClient = new Client()
      .setEndpoint(APPWRITE_ENDPOINT)
      .setProject(APPWRITE_PROJECT_ID);
  }
  return cachedClient;
}

export function getAppwriteAccount(): Account | null {
  const client = getAppwriteClient();
  if (!client) return null;
  if (!cachedAccount) {
    cachedAccount = new Account(client);
  }
  return cachedAccount;
}

export function getAppwriteTablesDB(): TablesDB | null {
  const client = getAppwriteClient();
  if (!client) return null;
  if (!cachedTablesDB) {
    cachedTablesDB = new TablesDB(client);
  }
  return cachedTablesDB;
}

export function getAppwriteRealtime(): Realtime | null {
  const client = getAppwriteClient();
  if (!client) return null;
  if (!cachedRealtime) {
    cachedRealtime = new Realtime(client);
  }
  return cachedRealtime;
}

export function getAppwriteDatabaseId(): string {
  return APPWRITE_DATABASE_ID;
}

// ---------------------------------------------------------------------------
// Auth change bus
// ---------------------------------------------------------------------------

const authListeners = new Set<() => void>();

export function onAuthChanged(listener: () => void): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

export function notifyAuthChanged(): void {
  cachedJwt = null;
  authListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore listener errors
    }
  });
}

// ---------------------------------------------------------------------------
// JWT + authenticated fetch against the Norys web API
// ---------------------------------------------------------------------------

let cachedJwt: { token: string; expiresAt: number } | null = null;

export async function getAppwriteJwt(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedJwt && cachedJwt.expiresAt > Date.now()) {
    return cachedJwt.token;
  }
  const account = getAppwriteAccount();
  if (!account) {
    throw new Error("Appwrite is not configured.");
  }
  const { jwt } = await account.createJWT();
  cachedJwt = {
    token: jwt,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  return jwt;
}

/**
 * Calls a Norys web API route (`/api/llm/*`, `/api/chats/*`, `/api/account/*`)
 * with the current Appwrite JWT as a Bearer token. Retries once on 401 after
 * forcing a fresh JWT (token expiry / session rotation).
 */
export async function fetchWithAppwriteAuth(
  path: string,
  init?: RequestInit
): Promise<Response> {
  const url = path.startsWith("http") ? path : apiUrl(path);

  const buildInit = (jwt: string): RequestInit => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${jwt}`);
    headers.set("X-Norys-Client", "expo"); // every /api/* call: tier grant + analytics (server gated by env flag)
    return { ...init, headers };
  };

  const token = await getAppwriteJwt(false);
  const res = await fetch(url, buildInit(token));
  if (res.status === 401) {
    const refreshed = await getAppwriteJwt(true);
    return fetch(url, buildInit(refreshed));
  }
  return res;
}

/**
 * Streaming variant for `/api/llm/chat` (SSE). React Native's global `fetch`
 * gives you a `ReadableStream` only through `expo/fetch` — the standard polyfill
 * buffers the whole body first, which would break token-by-token streaming.
 * Returns the expo FetchResponse (structurally compatible with `Response`).
 */
export async function fetchWithAppwriteAuthStream(
  path: string,
  init?: RequestInit
): Promise<Response> {
  const url = path.startsWith("http") ? path : apiUrl(path);

  const buildInit = (jwt: string) => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${jwt}`);
    headers.set("X-Norys-Client", "expo"); // every /api/* call: tier grant + analytics (server gated by env flag)
    return { ...init, headers, signal: init?.signal ?? undefined };
  };

  const token = await getAppwriteJwt(false);
  const res = await expoFetch(url, buildInit(token) as Parameters<typeof expoFetch>[1]);
  if (res.status === 401) {
    const refreshed = await getAppwriteJwt(true);
    return (await expoFetch(
      url,
      buildInit(refreshed) as Parameters<typeof expoFetch>[1]
    )) as unknown as Response;
  }
  return res as unknown as Response;
}

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

export async function fetchCurrentAppUser(): Promise<AppUser | null> {
  const account = getAppwriteAccount();
  if (!account) return null;

  try {
    const user = await account.get();
    let sessionProvider = "";
    try {
      const session = await account.getSession({ sessionId: "current" });
      sessionProvider = (session.provider || "").toLowerCase();
    } catch {
      // Session details optional
    }

    const isAnonymous =
      sessionProvider === "anonymous" || (!user.email && !user.phone);
    const provider: AppUser["provider"] = isAnonymous
      ? "anonymous"
      : sessionProvider === "google"
        ? "google"
        : "email";

    return {
      uid: user.$id,
      email: user.email ? user.email : null,
      emailVerified: Boolean(user.emailVerification),
      displayName: user.name ? user.name : null,
      photoURL: null,
      isAnonymous,
      provider,
    };
  } catch (err) {
    if (err instanceof AppwriteException && err.code === 401) {
      return null;
    }
    throw err;
  }
}

export async function signInAsGuest(): Promise<void> {
  const account = getAppwriteAccount();
  if (!account) throw new Error("Appwrite is not configured.");
  try {
    await account.createAnonymousSession();
  } catch (err) {
    // An anonymous session may already be active on this device.
    if (!(err instanceof AppwriteException && err.code === 409)) {
      throw err;
    }
  }
  // Nudge the SDK to persist the fresh cookie fallback immediately.
  await hydratePersistedCookieAfterWrite();
  notifyAuthChanged();
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<void> {
  const account = getAppwriteAccount();
  if (!account) throw new Error("Appwrite is not configured.");
  await account.createEmailPasswordSession({ email: email.trim(), password });
  await hydratePersistedCookieAfterWrite();
  notifyAuthChanged();
}

export async function createEmailAccount(
  email: string,
  password: string,
  name?: string
): Promise<void> {
  const account = getAppwriteAccount();
  if (!account) throw new Error("Appwrite is not configured.");
  const trimmedName = (name ?? "").trim();
  if (trimmedName) {
    await account.create({ userId: "unique()", email: email.trim(), password, name: trimmedName });
  } else {
    await account.create({ userId: "unique()", email: email.trim(), password });
  }
  await account.createEmailPasswordSession({ email: email.trim(), password });
  await hydratePersistedCookieAfterWrite();
  notifyAuthChanged();
}

/**
 * Some Appwrite deployments only return the fallback cookie header on the
 * response that creates the session. The SDK already stashed it through our
 * localStorage shim; flushing here makes it durable immediately.
 */
async function hydratePersistedCookieAfterWrite(): Promise<void> {
  const snapshot = memoryStore.get(COOKIE_FALLBACK_KEY) ?? "";
  if (!snapshot) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    await writeSecureSnapshot(snapshot);
  } catch {
    // best-effort
  }
}

export async function signOutCurrentSession(): Promise<void> {
  const account = getAppwriteAccount();
  if (account) {
    try {
      await account.deleteSession({ sessionId: "current" });
    } catch {
      // Session might already be gone — still clear local state below.
    }
  }
  cachedJwt = null;
  await clearPersistedAppwriteSession();
  notifyAuthChanged();
}

/**
 * Google sign-in is intentionally not wired on native yet: it needs a native
 * OAuth client id + redirect scheme configured in the Appwrite console for the
 * Android/iOS platform. Sign in with email or continue as a guest instead —
 * the account created here is the same Appwrite user you can later link with
 * Google on the web app.
 */
export function isGoogleSignInAvailable(): boolean {
  return false;
}

export const GOOGLE_SIGN_IN_WEB_ONLY_NOTE =
  "Google sign-in is available on the web app for now. Use email or guest here — your account is the same.";
