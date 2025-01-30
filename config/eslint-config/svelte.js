/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ["plugin:svelte/recommended", "@unnamed-startup-thing/eslint-config/base"],
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint", "import"],
  parserOptions: {
    sourceType: "module",
    ecmaVersion: 2020,
    extraFileExtensions: [".svelte"],
  },
  overrides: [
    {
      files: ["*.svelte"],
      parser: "svelte-eslint-parser",
      parserOptions: {
        parser: "@typescript-eslint/parser",
      },
      rules: {
        "import/no-mutable-exports": "off",
        "no-inner-declarations": "off",
        "no-return-assign": "off",
        "no-undef-init": "off",
        "no-unused-vars": "off",
        "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "$$.*" }],
        "prefer-const": ["error", { destructuring: "all" }],
      },
    },
    {
      files: ["*.svelte.js"],
      parser: "svelte-eslint-parser",
      parserOptions: {
        parser: "@typescript-eslint/parser",
      },
    },
    {
      files: ["*.svelte.ts"],
      parser: "svelte-eslint-parser",
      parserOptions: {
        parser: "@typescript-eslint/parser",
      },
    },
  ],
};
