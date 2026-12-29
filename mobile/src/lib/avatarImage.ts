/**
 * Avatar image picking + downscale — RN port of web's canvas helpers in
 * `src/components/CardEditorModal.tsx` (`resizeImageToBase64`) and
 * `src/lib/chat/npcAvatars.ts` (`resizeNpcAvatarToBase64`).
 *
 * Web: FileReader → <canvas> max 256px (card) / 128px (NPC) → JPEG 0.82 / 0.80,
 * card data URL must be <= 340000 chars (web's Appwrite document guard).
 * RN: expo-image-picker → expo-image-manipulator resize + base64 JPEG, with a
 * harder-compression loop when the result is over the same byte budgets.
 */
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { normalizeSideCharacterAvatarKey } from "./chat/npcAvatars";

export const CARD_AVATAR_MAX_SIZE = 256;
export const CARD_AVATAR_QUALITY = 0.82;
export const CARD_AVATAR_MAX_CHARS = 340000;
export const NPC_AVATAR_MAX_SIZE = 128;
export const NPC_AVATAR_QUALITY = 0.8;
/** `parseSideCharacterAvatarsJson` drops values longer than this. */
export const NPC_AVATAR_MAX_CHARS = 120000;

export type AvatarPickResult =
  | { status: "ok"; dataUrl: string }
  | { status: "cancelled" }
  | { status: "denied"; message: string }
  | { status: "error"; message: string };

export const AVATAR_PERMISSION_MESSAGE =
  "Photo access is off. Allow Photos access for Norys in your device settings to pick an avatar.";

async function pickImageUri(): Promise<
  | { status: "ok"; uri: string; width: number; height: number }
  | { status: "cancelled" }
  | { status: "denied"; message: string }
> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return { status: "denied", message: AVATAR_PERMISSION_MESSAGE };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: false,
    base64: false,
    quality: 1,
  });
  const asset = result.assets?.[0];
  if (result.canceled || !asset?.uri) return { status: "cancelled" };
  return { status: "ok", uri: asset.uri, width: asset.width ?? 0, height: asset.height ?? 0 };
}

async function renderBase64(
  uri: string,
  width: number,
  height: number,
  compress: number
): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  // Web: scale = min(1, maxSize / max(w, h)), then drawImage(w*scale, h*scale).
  context.resize({
    width: Math.max(1, width),
    height: Math.max(1, height),
  });
  const ref = await context.renderAsync();
  const out = await ref.saveAsync({
    base64: true,
    compress,
    format: SaveFormat.JPEG,
  });
  return `data:image/jpeg;base64,${out.base64 ?? ""}`;
}

async function downscaleToBudget(
  uri: string,
  srcWidth: number,
  srcHeight: number,
  maxSize: number,
  quality: number,
  maxChars: number
): Promise<string | null> {
  let scale = Math.min(1, maxSize / Math.max(srcWidth || maxSize, srcHeight || maxSize));
  let compress = quality;
  for (let step = 0; step < 4; step++) {
    const w = Math.max(1, Math.round(srcWidth * scale));
    const h = Math.max(1, Math.round(srcHeight * scale));
    const dataUrl = await renderBase64(uri, w, h, compress);
    if (dataUrl.length <= maxChars) return dataUrl;
    scale = Math.max(0.125, scale * 0.75);
    compress = Math.max(0.45, compress - 0.1);
  }
  return null;
}

async function pickAndDownscale(
  maxSize: number,
  quality: number,
  maxChars: number
): Promise<AvatarPickResult> {
  try {
    const picked = await pickImageUri();
    if (picked.status !== "ok") return picked;
    const dataUrl = await downscaleToBudget(
      picked.uri,
      picked.width,
      picked.height,
      maxSize,
      quality,
      maxChars
    );
    if (!dataUrl) {
      return {
        status: "error",
        message: "Image is too large after compression. Try a smaller image.",
      };
    }
    return { status: "ok", dataUrl };
  } catch {
    return { status: "error", message: "Could not decode image." };
  }
}

/** Card avatar: max 256px, JPEG 0.82, <= 340000 chars (web `resizeImageToBase64`). */
export function pickCardAvatar(): Promise<AvatarPickResult> {
  return pickAndDownscale(CARD_AVATAR_MAX_SIZE, CARD_AVATAR_QUALITY, CARD_AVATAR_MAX_CHARS);
}

/** Side-character avatar: max 128px, JPEG 0.80, <= 120000 chars (web `resizeNpcAvatarToBase64`). */
export function pickNpcAvatar(): Promise<AvatarPickResult> {
  return pickAndDownscale(NPC_AVATAR_MAX_SIZE, NPC_AVATAR_QUALITY, NPC_AVATAR_MAX_CHARS);
}

export function sideCharacterAvatarKey(name: string): string {
  return normalizeSideCharacterAvatarKey(name);
}
