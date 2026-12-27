import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#000000",
          900: "#000000",
          850: "#141416",
          800: "#1C1C1E",
          750: "#262629",
          700: "#2C2C2E",
          600: "#3A3A3C",
          500: "#48484A",
        },
        alabaster: {
          100: "#FFFFFF",
          200: "#EBEBF5",
          300: "#A1A1AA",
          400: "#8E8E93",
        },
        amberaccent: {
          300: "#64B5FF",
          400: "#409CFF",
          500: "#0A84FF",
          600: "#007AFF",
        },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          '"SF Pro Display"',
          "var(--font-sans)",
          "system-ui",
          "sans-serif",
        ],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
