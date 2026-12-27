/**
 * Side-character avatar helpers — port of web `src/lib/chat/npcAvatars.ts`.
 * The web `resizeNpcAvatarToBase64` (FileReader + <canvas>) is DOM-only and is
 * intentionally dropped; see `mobile/src/lib/images.ts` for the RN equivalent.
 */

export type SideCharacterAvatarMap = Record<string, string>;

export function normalizeSideCharacterAvatarKey(name: string): string {
  return name.trim().toLowerCase();
}

export function getSideCharacterAvatar(
  avatars: SideCharacterAvatarMap | undefined,
  speakerName: string | null | undefined
): string | null {
  if (!avatars || !speakerName) return null;
  const fullKey = normalizeSideCharacterAvatarKey(speakerName);
  if (avatars[fullKey]) return avatars[fullKey];
  const firstWord = fullKey.split(/\s+/)[0];
  if (firstWord && avatars[firstWord]) return avatars[firstWord];
  return null;
}

export function parseSideCharacterAvatarsJson(
  raw: unknown
): SideCharacterAvatarMap {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: SideCharacterAvatarMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const key = normalizeSideCharacterAvatarKey(k);
      if (
        key &&
        typeof v === "string" &&
        v.startsWith("data:image/") &&
        v.length <= 120000
      ) {
        out[key] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}
