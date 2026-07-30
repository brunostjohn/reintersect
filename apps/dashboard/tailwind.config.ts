import type { Config } from "tailwindcss";
import config from "@reintersect/tailwind-config";

export default {
  presets: [config as Partial<Config>],
  darkMode: ["class"],
  safelist: ["dark"],
  content: [
    "./src/**/*.{html,js,svelte,ts}",
    "../../packages/ui/src/**/*.{html,js,svelte,ts}",
    "../../packages/tiptap/src/svelte/**/*.{html,js,svelte,ts}",
  ],
} satisfies Config;
