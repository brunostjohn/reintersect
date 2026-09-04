import type { Config } from "tailwindcss";
import config from "@reintersect/tailwind-config";

export default {
  presets: [config as Partial<Config>],
  content: ["./src/**/*.{html,js,svelte,ts}"],
} satisfies Config;
