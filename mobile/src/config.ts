/**
 * Runtime configuration for the Norys mobile app.
 *
 * Only PUBLIC values live here (Appwrite endpoint / project id / database id,
 * and the web origin that hosts /api/llm/*). Anything secret
 * (OPENROUTER_API_KEY, APPWRITE_API_KEY, payment secrets) must NEVER be
 * referenced from the mobile bundle — the app always talks to the web API
 * routes, which hold those keys server-side.
 *
 * `EXPO_PUBLIC_*` vars are inlined at bundle time by Expo. Copy `.env.example`
 * to `.env` and fill in real values before building.
 */

function clean(value: string | undefined | null): string {
  return typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";
}

const rawEndpoint = clean(process.env.EXPO_PUBLIC_APPWRITE_ENDPOINT);
const rawProjectId = clean(process.env.EXPO_PUBLIC_APPWRITE_PROJECT_ID);
const rawDatabaseId = clean(process.env.EXPO_PUBLIC_APPWRITE_DATABASE_ID);
const rawApiBase = clean(process.env.EXPO_PUBLIC_NORYS_API_BASE);

export const APPWRITE_ENDPOINT = rawEndpoint;
export const APPWRITE_PROJECT_ID = rawProjectId;
export const APPWRITE_DATABASE_ID = rawDatabaseId || "rocturne";

/** Web origin that serves /api/llm/*, /api/chats/* and /api/account/*. */
export const NORYS_API_BASE = rawApiBase || "https://norys.lol";

export const APP_NAME = "Norys";
export const APP_VERSION = "1.0.0";

export function isAppwriteConfigured(): boolean {
  return Boolean(APPWRITE_ENDPOINT && APPWRITE_PROJECT_ID);
}

/** Builds an absolute URL against the Norys web API origin. */
export function apiUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${NORYS_API_BASE}${suffix}`;
}

/**
 * True when the app was launched against a non-production API/bundle variant.
 * Kept as a plain constant; features must not branch on it for tier logic.
 */
export const IS_DEV = __DEV__;
