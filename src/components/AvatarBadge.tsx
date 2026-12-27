"use client";

import React from "react";
import { CharacterCard } from "@/lib/appwrite/schema";

interface AvatarBadgeProps {
  character: Pick<
    CharacterCard,
    "name" | "avatarType" | "avatarValue" | "avatarColorHex"
  >;
  size?: "sm" | "md" | "lg";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const SIZE_PX: Record<NonNullable<AvatarBadgeProps["size"]>, number> = {
  sm: 32,
  md: 40,
  lg: 56,
};

export const APPLE_AVATAR_SWATCHES = [
  { hex: "#0A84FF", label: "Blue", gradient: "linear-gradient(180deg, #3B9EFF 0%, #007AFF 100%)" },
  { hex: "#5E5CE6", label: "Indigo", gradient: "linear-gradient(180deg, #7D7AFF 0%, #5856D6 100%)" },
  { hex: "#AF52DE", label: "Purple", gradient: "linear-gradient(180deg, #C77DFF 0%, #9B30D9 100%)" },
  { hex: "#FF2D55", label: "Rose", gradient: "linear-gradient(180deg, #FF5C7C 0%, #E01E48 100%)" },
  { hex: "#FF453A", label: "Red", gradient: "linear-gradient(180deg, #FF6961 0%, #D70015 100%)" },
  { hex: "#FF9F0A", label: "Orange", gradient: "linear-gradient(180deg, #FFB340 0%, #E07A00 100%)" },
  { hex: "#30D158", label: "Green", gradient: "linear-gradient(180deg, #4CD964 0%, #248A3D 100%)" },
  { hex: "#00C7BE", label: "Mint", gradient: "linear-gradient(180deg, #32E0D6 0%, #009B94 100%)" },
  { hex: "#32ADE6", label: "Teal", gradient: "linear-gradient(180deg, #5AC8FA 0%, #0284C7 100%)" },
  { hex: "#8E8E93", label: "Graphite", gradient: "linear-gradient(180deg, #9A9AA0 0%, #68686E 100%)" },
] as const;

const LEGACY_HEX_MAP: Record<string, string> = {
  "#BF5AF2": "#AF52DE",
  "#FF375F": "#FF2D55",
  "#64D2FF": "#32ADE6",
};

const SWATCH_MAP = new Map<string, string>(
  APPLE_AVATAR_SWATCHES.map((s) => [s.hex, s.gradient])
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

export function getAppleMonogramGradient(hex?: string, seedName?: string): string {
  const canonical = resolveAvatarColorHex(hex, seedName);
  return SWATCH_MAP.get(canonical) ?? APPLE_AVATAR_SWATCHES[0].gradient;
}

export function AvatarBadge({ character, size = "md" }: AvatarBadgeProps) {
  const sizeClass =
    size === "sm"
      ? "w-8 h-8 text-xs rounded-full"
      : size === "lg"
      ? "w-14 h-14 text-base rounded-full"
      : "w-10 h-10 text-sm rounded-full";
  const px = SIZE_PX[size];

  if (character.avatarType === "BASE64" && character.avatarValue) {
    const val = character.avatarValue;
    const src =
      val.startsWith("data:") || val.startsWith("/") || val.startsWith("http")
        ? val
        : `data:image/jpeg;base64,${val}`;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={character.name}
        width={px}
        height={px}
        className={`${sizeClass} object-cover shrink-0 bg-[#2C2C2E]`}
      />
    );
  }

  return (
    <div
      style={{
        background: getAppleMonogramGradient(character.avatarColorHex, character.name),
      }}
      className={`${sizeClass} text-white font-semibold tracking-[-0.02em] flex items-center justify-center shrink-0 select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]`}
    >
      {getInitials(character.name)}
    </div>
  );
}
