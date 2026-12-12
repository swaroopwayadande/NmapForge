import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0d0f12",
          900: "#111418",
          850: "#15191e",
          800: "#1a1f25",
          750: "#20262e",
          700: "#2b323c",
          600: "#3a4350",
        },
        forge: {
          50: "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#4c8dff",
          500: "#2f6feb",
          600: "#255bc4",
        },
        signal: {
          DEFAULT: "#3fb950",
          dim: "#2ea043",
          glow: "#7ee787",
        },
      },
      fontFamily: {
        sans: [
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Ubuntu",
          "Cantarell",
          "Noto Sans",
          "sans-serif",
        ],
        mono: [
          "'JetBrains Mono Variable'",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        panel: "0 8px 24px -16px rgba(0,0,0,.8)",
        glow: "none",
      },
      keyframes: {
        "soft-pulse": {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "1" },
        },
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(3px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          "0%": { opacity: "0", transform: "translateX(12px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
      },
      animation: {
        "soft-pulse": "soft-pulse 2s ease-in-out infinite",
        "fade-up": "fade-up .16s ease-out",
        "slide-in": "slide-in .18s ease-out",
      },
    },
  },
  plugins: [],
} satisfies Config;
