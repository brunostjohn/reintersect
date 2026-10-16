import containerQueries from "@tailwindcss/container-queries";
import { fontFamily } from "tailwindcss/defaultTheme";
import plugin from "tailwindcss/plugin";
import tailwindcssAnimate from "tailwindcss-animate";

const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";

/** @type {import('tailwindcss').Config} */
const config = {
  darkMode: "class",
  content: [
    "./src/**/*.{html,js,svelte,ts}",
    "../../apps/dashboard/src/**/*.{html,js,svelte,ts}",
    "../../packages/ui/src/**/*.{html,js,svelte,ts}",
  ],
  safelist: ["dark"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        brand: {
          50: "#f5f3ff",
          100: "#ece9fe",
          200: "#dcd6fe",
          300: "#c2b5fd",
          400: "#a48bfa",
          500: "#9068f7",
          600: "#773aed",
          700: "#6828d9",
          800: "#5721b6",
          900: "#491d95",
          950: "#2c1065",
        },
        border: "hsl(var(--border) / <alpha-value>)",
        input: "hsl(var(--input) / <alpha-value>)",
        ring: "hsl(var(--ring) / <alpha-value>)",
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        primary: {
          DEFAULT: "hsl(var(--primary) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground) / <alpha-value>)",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary) / <alpha-value>)",
          foreground: "hsl(var(--secondary-foreground) / <alpha-value>)",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
        },
        success: {
          DEFAULT: "hsl(var(--success) / <alpha-value>)",
          foreground: "hsl(var(--success-foreground) / <alpha-value>)",
        },
        warning: {
          DEFAULT: "hsl(var(--warning) / <alpha-value>)",
          foreground: "hsl(var(--warning-foreground) / <alpha-value>)",
        },
        info: {
          DEFAULT: "hsl(var(--info) / <alpha-value>)",
          foreground: "hsl(var(--info-foreground) / <alpha-value>)",
        },
        done: {
          DEFAULT: "hsl(var(--done) / <alpha-value>)",
          foreground: "hsl(var(--done-foreground) / <alpha-value>)",
        },
        tone: {
          neutral: "hsl(var(--tone-neutral-ink) / <alpha-value>)",
          info: "hsl(var(--tone-info-ink) / <alpha-value>)",
          success: "hsl(var(--tone-success-ink) / <alpha-value>)",
          warning: "hsl(var(--tone-warning-ink) / <alpha-value>)",
          danger: "hsl(var(--tone-danger-ink) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted) / <alpha-value>)",
          foreground: "hsl(var(--muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground) / <alpha-value>)",
        },
        popover: {
          DEFAULT: "hsl(var(--popover) / <alpha-value>)",
          foreground: "hsl(var(--popover-foreground) / <alpha-value>)",
        },
        card: {
          DEFAULT: "hsl(var(--card) / <alpha-value>)",
          foreground: "hsl(var(--card-foreground) / <alpha-value>)",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent) / 0.4)",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          '"SF Pro Display"',
          '"SF Pro"',
          '"Geist Variable"',
          ...fontFamily.sans,
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          '"SF Mono"',
          "Menlo",
          '"Geist Mono Variable"',
          "Monaco",
          "Consolas",
          '"Liberation Mono"',
          '"Courier New"',
          "monospace",
        ],
        serif: ["Instrument Serif", ...fontFamily.serif],
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--bits-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--bits-accordion-content-height)" },
          to: { height: "0" },
        },
        "caret-blink": {
          "0%,70%,100%": { opacity: "1" },
          "20%,50%": { opacity: "0" },
        },
        "chain-step-reveal": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "chain-rail-draw": {
          from: { transform: "translateX(-50%) scaleY(0)" },
          to: { transform: "translateX(-50%) scaleY(1)" },
        },
        "chain-settle-in": {
          from: { opacity: "0", filter: "blur(2px)" },
          to: { opacity: "1", filter: "blur(0)" },
        },
        // bits-ui collapsible, mirroring the accordion pair above.
        "collapsible-down": {
          from: { height: "0" },
          to: { height: "var(--bits-collapsible-content-height)" },
        },
        "collapsible-up": {
          from: { height: "var(--bits-collapsible-content-height)" },
          to: { height: "0" },
        },
        "message-reveal": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "none" },
        },
        // Ported from SikandarJODD/ai-elements src/app.css (Tailwind v4 @theme block).
        "shiny-text": {
          "0%,90%,100%": {
            "background-position": "calc(-100% - var(--shiny-width)) 0",
          },
          "30%,60%": {
            "background-position": "calc(100% + var(--shiny-width)) 0",
          },
        },
      },
      animation: {
        "accordion-down": `accordion-down 0.2s ${EASE_OUT_STRONG}`,
        "accordion-up": `accordion-up 0.2s ${EASE_OUT_STRONG}`,
        "caret-blink": "caret-blink 1.25s ease-out infinite",
        "chain-chevron-in": `chain-step-reveal 150ms ${EASE_OUT_STRONG} both`,
        "chain-rail-draw": `chain-rail-draw 200ms ${EASE_OUT_STRONG}`,
        "chain-settle-in": `chain-settle-in 150ms ${EASE_OUT_STRONG} both`,
        "chain-step-reveal": "chain-step-reveal 500ms ease-out",
        "collapsible-down": `collapsible-down 0.2s ${EASE_OUT_STRONG}`,
        "collapsible-up": `collapsible-up 0.2s ${EASE_OUT_STRONG}`,
        "message-reveal": `message-reveal 200ms ${EASE_OUT_STRONG} both`,
        "shiny-text": "shiny-text 4s infinite",
      },
    },
  },
  plugins: [
    tailwindcssAnimate,
    containerQueries,
    plugin(({ addVariant }) => {
      // Targets the page theme rather than the nearest `.dark` scope, so it still works on
      // elements that opt into dark tokens themselves (the billing plan cards). `dark:` is
      // a descendant selector and cannot match such an element.
      addVariant("light", "html:not(.dark) &");
    }),
    plugin(({ addVariant }) => {
      // html.todesktop is added by ToDesktop's preload before any page script runs;
      // body.re-in-desktop-env is kept as a JS-set fallback for the legacy Electron shell.
      addVariant("desktop", [
        "html.todesktop &",
        "body.re-in-desktop-env &",
        "body.re-in-desktop-env&",
      ]);
      addVariant("desktop-mac", "html.todesktop-platform-darwin &");
      addVariant("desktop-windows", "html.todesktop-platform-win32 &");
      addVariant("desktop-linux", "html.todesktop-platform-linux &");
    }),
    plugin(({ addUtilities }) => {
      addUtilities({
        ".no-drag": {
          "app-region": "no-drag",
          "-webkit-app-region": "no-drag",
        },
        ".drag": {
          "app-region": "drag",
          "-webkit-app-region": "drag",
        },
        ".not-selectable": {
          "user-select": "none",
          "-webkit-user-select": "none",
        },
        ".selectable": {
          "user-select": "text",
          "-webkit-user-select": "text",
        },
      });
    }),
  ],
};

export default config;
