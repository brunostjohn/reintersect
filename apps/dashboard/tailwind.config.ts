import type { Config } from "tailwindcss";
import config from "@reintersect/tailwind-config";

export default {
  presets: [config as Partial<Config>],
  darkMode: ["class"],
  safelist: ["dark"],
  content: [
    "./src/**/*.{html,js,svelte,ts}",
    "../../packages/ui/dist/**/*.{html,js,svelte,ts}",
    "../../packages/tiptap/src/svelte/**/*.{html,js,svelte,ts}",
    "../../packages/tiptap/dist/svelte/**/*.{html,js,svelte,ts}",
  ],
} satisfies Config;
