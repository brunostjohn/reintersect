import type { Config } from "tailwindcss";
import reConfig from "@reintersect/tailwind-config";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{html,js,svelte,ts,tsx}"],
  safelist: ["dark"],
  presets: [reConfig],
};

export default config;
