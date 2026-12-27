/**
 * Appwrite table ids — identical to the web app (`src/lib/appwrite/tables.ts`).
 * Do not rename: the mobile app shares the same Appwrite project/tables.
 */
export const APPWRITE_TABLES = {
  settings: "settings",
  presets: "presets",
  characters: "characters",
  personas: "personas",
  chats: "chats",
  messages: "messages",
  memories: "memories",
  entitlements: "entitlements",
  payments: "payments",
} as const;
