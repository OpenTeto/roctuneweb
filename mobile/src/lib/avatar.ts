/**
 * Avatar helpers ported from web `AvatarBadge.tsx` / `speakerColors.ts`.
 * RN can't use CSS gradients, so a monogram avatar uses an Expo LinearGradient
 * with the same start/end colors as the web swatches.
 */

import { colors } from "../theme/tokens";
import { apiUrl } from "../config";

export interface AvatarSwatch {
  hex: string;
  label: string;
  gradient: readonly [string, string];
}

export const APPLE_AVATAR_SWATCHES: readonly AvatarSwatch[] = [
  { hex: "#0A84FF", label: "Blue", gradient: ["#3B9EFF", "#007AFF"] },
  { hex: "#5E5CE6", label: "Indigo", gradient: ["#7D7AFF", "#5856D6"] },
  { hex: "#AF52DE", label: "Purple", gradient: ["#C77DFF", "#9B30D9"] },
  { hex: "#FF2D55", label: "Rose", gradient: ["#FF5C7C", "#E01E48"] },
  { hex: "#FF453A", label: "Red", gradient: ["#FF6961", "#D70015"] },
  { hex: "#FF9F0A", label: "Orange", gradient: ["#FFB340", "#E07A00"] },
  { hex: "#30D158", label: "Green", gradient: ["#4CD964", "#248A3D"] },
  { hex: "#00C7BE", label: "Mint", gradient: ["#32E0D6", "#009B94"] },
  { hex: "#32ADE6", label: "Teal", gradient: ["#5AC8FA", "#0284C7"] },
  { hex: "#8E8E93", label: "Graphite", gradient: ["#9A9AA0", "#68686E"] },
] as const;

const LEGACY_HEX_MAP: Record<string, string> = {
  "#BF5AF2": "#AF52DE",
  "#FF375F": "#FF2D55",
  "#64D2FF": "#32ADE6",
};

const SWATCH_MAP = new Map<string, AvatarSwatch>(
  APPLE_AVATAR_SWATCHES.map((s) => [s.hex, s])
);

export function resolveAvatarColorHex(hex?: string, seedName?: string): string {
  const upper = hex?.trim().toUpperCase() ?? "";
  const mapped = LEGACY_HEX_MAP[upper] ?? upper;
  if (SWATCH_MAP.has(mapped)) return mapped;

  const seed = (seedName ?? "Character").trim() || "Character";
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const colorfulCount = APPLE_AVATAR_SWATCHES.length - 1;
  return APPLE_AVATAR_SWATCHES[hash % colorfulCount].hex;
}

export function getAvatarGradient(
  hex?: string,
  seedName?: string
): readonly [string, string] {
  const canonical = resolveAvatarColorHex(hex, seedName);
  return SWATCH_MAP.get(canonical)?.gradient ?? APPLE_AVATAR_SWATCHES[0].gradient;
}

export function getAvatarSolidColor(hex?: string, seedName?: string): string {
  return resolveAvatarColorHex(hex, seedName);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function avatarImageSource(avatarValue: string): string | null {
  const val = avatarValue.trim();
  if (!val) return null;
  if (val.startsWith("data:") || val.startsWith("http") || val.startsWith("file:")) {
    return val;
  }
  // Web-relative asset paths (Discover catalog "/discover/*.jpg") live on the
  // web origin; resolve against the API base instead of treating as base64.
  if (val.startsWith("/")) {
    return apiUrl(val);
  }
  return `data:image/jpeg;base64,${val}`;
}

export const AVATAR_FALLBACK_COLOR = colors.alabaster400;
