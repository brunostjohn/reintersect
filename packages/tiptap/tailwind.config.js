const { join, dirname } = require("node:path");
const config = require("@reintersect/tailwind-config");

/** @type {import('tailwindcss').Config} */
const rnConfig = {
  content: [
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    join(dirname(require.resolve("@reintersect/ui-react-native")), "**/*.{js,mjs,ts,mts}"),
  ],
  presets: [require("@reintersect/ui-react-native/preset")],
};

/** @type {import('tailwindcss').Config} */
const svelteConfig = {
  presets: [config],
  darkMode: ["class"],
  safelist: ["dark"],
  content: ["./src/**/*.{html,js,svelte,ts}", "../../packages/ui/dist/**/*.{html,js,svelte,ts}"],
};

/** @type {import('tailwindcss').Config} */
module.exports = process.env.SVELTE_STORYBOOK ? svelteConfig : rnConfig;
