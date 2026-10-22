import type { Config } from "tailwindcss";
import config from "@reintersect/tailwind-config";

export default {
  presets: [config as Partial<Config>],
  theme: {
    extend: {
      colors: {
        sidebar: {
          accent: "var(--sidebar-interaction-background, hsl(var(--sidebar-accent) / 0.4))",
        },
      },
    },
  },
  future: {
    hoverOnlyWhenSupported: true,
  },
  darkMode: ["class"],
  safelist: ["dark"],
  content: [
    "./src/**/*.{html,js,svelte,ts}",
    "../../packages/ui/src/**/*.{html,js,svelte,ts}",
    "../../packages/tiptap-svelte/src/**/*.{html,js,svelte,ts}",
    "../../packages/recap-svelte/src/**/*.{html,js,svelte,ts}",
    "../../packages/connect-svelte/src/**/*.{html,js,svelte,ts}",
    "../../packages/agent-markdown-svelte/src/**/*.{html,js,svelte,ts}",
    "../../packages/passport-svelte/src/**/*.{html,js,svelte,ts}",
    "./node_modules/svelte-streamdown/**/*.{html,js,svelte,ts}",
    "./node_modules/streamdown-svelte/**/*.{html,js,svelte,ts}",
  ],
} satisfies Config;
