import type { Config } from "tailwindcss";
import config from "@reintersect/tailwind-config";
import { fontFamily } from "tailwindcss/defaultTheme";

export default {
  presets: [config as Partial<Config>],
  darkMode: ["class"],
  content: [
    "./src/**/*.{html,js,svelte,ts}",
    "../../packages/ui/src/lib/components/ui/dialog/*.svelte",
    "../../packages/ui/src/lib/components/ui/BlobatarAvatar.svelte",
    "../../packages/ui/src/lib/components/ui/skeleton/*.svelte",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Geist Variable", "Geist Fallback", ...fontFamily.sans],
      },
    },
  },
} satisfies Config;
