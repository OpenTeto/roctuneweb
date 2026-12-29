/**
 * Norys iOS-dark design tokens — exact values mirrored from the web
 * `tailwind.config.ts` / `src/app/globals.css` so mobile and web feel like the
 * same product.
 */

export const colors = {
  // obsidian scale (backgrounds / surfaces)
  black: "#000000",
  tabBar: "#0A0A0B",
  obsidian950: "#000000",
  obsidian900: "#000000",
  obsidian850: "#141416",
  obsidian800: "#1C1C1E",
  obsidian750: "#262629",
  obsidian700: "#2C2C2E",
  obsidian600: "#3A3A3C",
  obsidian500: "#48484A",

  // alabaster scale (text)
  white: "#FFFFFF",
  alabaster200: "#EBEBF5",
  alabaster250: "#AEAEB2",
  alabaster300: "#A1A1AA",
  alabaster400: "#8E8E93",
  muted: "#636366",
  subtleText: "#98989F",

  // accent (Apple system blue — named "amberaccent" historically on web)
  accent: "#0A84FF",
  accentBright: "#409CFF",
  accentTint: "#64B5FF",
  accentDeep: "#007AFF",
  /** Web auth scene italic accent (#c8dcff) and active Discover pill (#F5F5F7). */
  accentSoft: "#C8DCFF",
  frost: "#F5F5F7",

  // semantic
  danger: "#FF453A",
  dangerBright: "#FF6961",
  dangerSoft: "rgba(255, 69, 58, 0.14)",
  success: "#30D158",
  successSoft: "rgba(48, 209, 88, 0.14)",
  warning: "#FF9F0A",
  warningSoft: "rgba(255, 159, 10, 0.14)",

  // chrome
  hairline: "rgba(255, 255, 255, 0.06)",
  hairlineStrong: "rgba(255, 255, 255, 0.12)",
  glassFill: "rgba(255, 255, 255, 0.08)",
  glassBorder: "rgba(255, 255, 255, 0.10)",
  overlay: "rgba(0, 0, 0, 0.62)",
  scrim: "rgba(0, 0, 0, 0.55)",
  userBubble: "#007AFF",
  assistantBubble: "#262629",
  inputFill: "#1C1C1E",
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const radii = {
  row: 11,
  input: 12,
  bubble: 20,
  bubbleTail: 5,
  card: 18,
  cardLarge: 22,
  sheet: 24,
  pill: 999,
  full: 999,
} as const;

export const typography = {
  // Family names are the exact names registered via expo-google-fonts.
  sans: "PlusJakartaSans_400Regular",
  sansMedium: "PlusJakartaSans_500Medium",
  sansSemiBold: "PlusJakartaSans_600SemiBold",
  sansBold: "PlusJakartaSans_700Bold",
  serif: "Lora_400Regular",
  serifItalic: "Lora_400Regular_Italic",
  serifMedium: "Lora_500Medium",
  serifSemiBold: "Lora_600SemiBold",
  mono: "JetBrainsMono_400Regular",
  monoMedium: "JetBrainsMono_500Medium",
  monoBold: "JetBrainsMono_700Bold",
} as const;

export const fontSize = {
  micro: 10,
  caption: 11,
  small: 12,
  body: 13,
  base: 14,
  input: 15,
  prose: 16.5,
  title: 17,
  heading: 22,
  display: 28,
  hero: 34,
} as const;

export const lineHeight = {
  tight: 1.2,
  snug: 1.35,
  normal: 1.45,
  relaxed: 1.55,
  loose: 1.65,
} as const;

/**
 * iOS-like motion curves. Reanimated `withTiming` uses a bezier; the spring
 * configs approximate the web `--ios-spring` / `--ios-bounce` CSS curves.
 */
export const motion = {
  spring: { damping: 18, stiffness: 240, mass: 0.9 },
  springSnappy: { damping: 20, stiffness: 320, mass: 0.7 },
  springBouncy: { damping: 13, stiffness: 220, mass: 0.8 },
  press: { damping: 16, stiffness: 380, mass: 0.6 },
  timing: 220,
  timingFast: 140,
  timingSlow: 320,
} as const;

export const layout = {
  screenPadding: 16,
  tabBarHeight: 54,
  headerHeight: 48,
  avatarSm: 32,
  avatarMd: 40,
  avatarLg: 56,
  avatarXl: 64,
  composeMaxHeight: 140,
} as const;

/** The iOS spring bezier equivalent of `--ios-spring` for timing animations. */
export const IOS_EASING = [0.32, 0.72, 0, 1] as const;

export const avatarSwatches = [
  { hex: "#0A84FF", label: "Blue" },
  { hex: "#5E5CE6", label: "Indigo" },
  { hex: "#AF52DE", label: "Purple" },
  { hex: "#FF2D55", label: "Rose" },
  { hex: "#FF453A", label: "Red" },
  { hex: "#FF9F0A", label: "Orange" },
  { hex: "#30D158", label: "Green" },
  { hex: "#00C7BE", label: "Mint" },
  { hex: "#32ADE6", label: "Teal" },
  { hex: "#8E8E93", label: "Graphite" },
] as const;

export type AvatarSwatchHex = (typeof avatarSwatches)[number]["hex"];
