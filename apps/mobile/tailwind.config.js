const { join, dirname } = require("node:path");

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    join(dirname(require.resolve("@reintersect/ui-react-native")), "**/*.{js,mjs,ts,mts}"),
    join(dirname(require.resolve("@reintersect/tiptap/react-native")), "**/*.{js,mjs,ts,mts}"),
  ],
  presets: [require("@reintersect/ui-react-native/preset")],
};
