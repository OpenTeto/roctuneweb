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

export async function resizeNpcAvatarToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 128;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not available"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => reject(new Error("Could not decode image"));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}
