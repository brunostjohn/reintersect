import type { Config } from "tailwindcss";
import config from "@reintersect/tailwind-config";

export default {
  presets: [config as Partial<Config>],
  future: {
    hoverOnlyWhenSupported: true,
  },
  darkMode: ["class"],
  safelist: ["dark"],
  content: [
    "./src/**/*.{html,js,svelte,ts}",
    "../ui/src/**/*.{html,js,svelte,ts}",
    "../tiptap-svelte/src/**/*.{html,js,svelte,ts}",
  ],
} satisfies Config;
