export interface SpeakerColorTheme {
  id: string;
  hex: string;
  avatarGradient: string;
  bubbleBgHex: string;
  bubbleBorderHex: string;
  accentBorderHex: string;
  nameHex: string;
  accentHex: string;
}

const SPEAKER_PALETTES: readonly SpeakerColorTheme[] = [
  {
    id: "sakura",
    hex: "#FF7AB6",
    avatarGradient: "linear-gradient(180deg, #FFA3CE 0%, #E05A97 100%)",
    bubbleBgHex: "#2D2429",
    bubbleBorderHex: "rgba(255, 148, 198, 0.14)",
    accentBorderHex: "rgba(255, 122, 182, 0.55)",
    nameHex: "#FFA8D0",
    accentHex: "#FF7AB6",
  },
  {
    id: "lavender",
    hex: "#B794F6",
    avatarGradient: "linear-gradient(180deg, #D1B8FF 0%, #8E63DE 100%)",
    bubbleBgHex: "#29242E",
    bubbleBorderHex: "rgba(183, 148, 246, 0.14)",
    accentBorderHex: "rgba(183, 148, 246, 0.55)",
    nameHex: "#CFB4FF",
    accentHex: "#B794F6",
  },
  {
    id: "magenta",
    hex: "#E879F9",
    avatarGradient: "linear-gradient(180deg, #F5A3FF 0%, #C04CD4 100%)",
    bubbleBgHex: "#2D232C",
    bubbleBorderHex: "rgba(232, 121, 249, 0.14)",
    accentBorderHex: "rgba(232, 121, 249, 0.55)",
    nameHex: "#F0A8FC",
    accentHex: "#E879F9",
  },
  {
    id: "rose",
    hex: "#FF5C7C",
    avatarGradient: "linear-gradient(180deg, #FF8BA2 0%, #D9385A 100%)",
    bubbleBgHex: "#2E2427",
    bubbleBorderHex: "rgba(255, 92, 124, 0.14)",
    accentBorderHex: "rgba(255, 92, 124, 0.55)",
    nameHex: "#FF94AA",
    accentHex: "#FF5C7C",
  },
  {
    id: "coral",
    hex: "#FF8A80",
    avatarGradient: "linear-gradient(180deg, #FFB0A8 0%, #E05A50 100%)",
    bubbleBgHex: "#2E2525",
    bubbleBorderHex: "rgba(255, 138, 128, 0.14)",
    accentBorderHex: "rgba(255, 138, 128, 0.55)",
    nameHex: "#FFB0A8",
    accentHex: "#FF8A80",
  },
  {
    id: "periwinkle",
    hex: "#8B9CF6",
    avatarGradient: "linear-gradient(180deg, #B2BFFF 0%, #5F72D9 100%)",
    bubbleBgHex: "#252530",
    bubbleBorderHex: "rgba(139, 156, 246, 0.14)",
    accentBorderHex: "rgba(139, 156, 246, 0.55)",
    nameHex: "#B5C2FF",
    accentHex: "#8B9CF6",
  },
  {
    id: "crimson",
    hex: "#F46B7D",
    avatarGradient: "linear-gradient(180deg, #FA96A4 0%, #C93B50 100%)",
    bubbleBgHex: "#2E2326",
    bubbleBorderHex: "rgba(244, 107, 125, 0.14)",
    accentBorderHex: "rgba(244, 107, 125, 0.55)",
    nameHex: "#FA9DAA",
    accentHex: "#F46B7D",
  },
  {
    id: "lilac",
    hex: "#AF52DE",
    avatarGradient: "linear-gradient(180deg, #C77DFF 0%, #8E33C7 100%)",
    bubbleBgHex: "#282430",
    bubbleBorderHex: "rgba(199, 125, 255, 0.14)",
    accentBorderHex: "rgba(199, 125, 255, 0.55)",
    nameHex: "#D5A0FF",
    accentHex: "#AF52DE",
  },
];

const LEGACY_HEX_MAP: Record<string, string> = {
  "#BF5AF2": "#AF52DE",
  "#FF375F": "#FF5C7C",
  "#FF2D55": "#FF5C7C",
  "#64D2FF": "#8B9CF6",
};

function normalizeHex(hex?: string): string {
  const upper = hex?.trim().toUpperCase() ?? "";
  return LEGACY_HEX_MAP[upper] ?? upper;
}

function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function getSpeakerColorTheme(
  name: string,
  excludeHex?: string
): SpeakerColorTheme {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return SPEAKER_PALETTES[0];
  let idx = fnv1aHash(normalized) % SPEAKER_PALETTES.length;
  const blocked = normalizeHex(excludeHex);
  if (blocked && SPEAKER_PALETTES[idx].hex === blocked) {
    idx = (idx + 1) % SPEAKER_PALETTES.length;
  }
  return SPEAKER_PALETTES[idx];
}

export function getSpeakerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length >= 2) {
    const first = Array.from(parts[0])[0] ?? "";
    const second = Array.from(parts[1])[0] ?? "";
    return `${first}${second}`.toLocaleUpperCase();
  }
  return Array.from(parts[0]).slice(0, 2).join("").toLocaleUpperCase();
}
