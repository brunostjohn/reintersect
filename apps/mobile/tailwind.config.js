const { join, dirname } = require("node:path");

const uiReactNativeRoot = dirname(require.resolve("@reintersect/ui-react-native"));

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    join(uiReactNativeRoot, "{app,components,hooks,lib}/**/*.{js,jsx,mjs,ts,mts,tsx}"),
    join(uiReactNativeRoot, "exports.ts"),
    join(
      dirname(require.resolve("@reintersect/tiptap/react-native")),
      "**/*.{js,jsx,mjs,ts,mts,tsx}",
    ),
  ],
  presets: [require("@reintersect/ui-react-native/preset")],
};
