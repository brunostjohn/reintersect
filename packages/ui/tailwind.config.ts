import type { Config } from "tailwindcss";
import config from "@unnamed-startup-thing/tailwind-config";

export default {
  presets: [config as Partial<Config>],
  darkMode: ["class"],
  safelist: ["dark"],
  content: ["./src/**/*.{html,js,svelte,ts}"],
} satisfies Config;
