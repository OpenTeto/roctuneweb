"use client";

import {
  Account,
  AppwriteException,
  Client,
  Realtime,
  TablesDB,
} from "appwrite";
import { APPWRITE_TABLES } from "@/lib/appwrite/tables";

export { APPWRITE_TABLES };

export interface AppUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
  provider: "anonymous" | "google" | "email";
}

export const APPWRITE_ENDPOINT =
  process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT?.trim() || "";
export const APPWRITE_PROJECT_ID =
  process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID?.trim() || "";
export const APPWRITE_DATABASE_ID =
  process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID?.trim() || "rocturne";

let cachedClient: Client | null = null;
let cachedAccount: Account | null = null;
let cachedTablesDB: TablesDB | null = null;
let cachedRealtime: Realtime | null = null;

export function isAppwriteConfigured(): boolean {
  return Boolean(APPWRITE_ENDPOINT && APPWRITE_PROJECT_ID);
}

export function getAppwriteClient(): Client | null {
  if (!isAppwriteConfigured()) return null;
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

const authListeners = new Set<() => void>();

export function onAuthChanged(listener: () => void): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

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

export async function fetchWithAppwriteAuth(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const buildInit = (jwt: string): RequestInit => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${jwt}`);
    return { ...init, headers };
  };

  const token = await getAppwriteJwt(false);
  const res = await fetch(input, buildInit(token));
  if (res.status === 401) {
    const refreshed = await getAppwriteJwt(true);
    return fetch(input, buildInit(refreshed));
  }
  return res;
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
