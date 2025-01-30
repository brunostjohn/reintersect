/** @type {import("prettier").Config} */
const config = {
  singleQuote: false,
  trailingComma: "es5",
  printWidth: 100,
  plugins: ["prettier-plugin-svelte", "prettier-plugin-tailwindcss", "prettier-plugin-package"],
  overrides: [
    {
      files: "*.svelte",
      options: {
        parser: "svelte",
      },
    },
  ],
};

export default config;
