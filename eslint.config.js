import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import { parser as tsParser, configs as tsConfigs } from "typescript-eslint";
import globals from "globals";
import { importX } from "eslint-plugin-import-x";
import pluginQuery from "@tanstack/eslint-plugin-query";
import eslintConfigPrettier from "eslint-config-prettier/flat";

const ignores = [
  "**/.turbo/",
  "**/.svelte-kit/",
  "**/build/",
  "**/dist/",
  "**/package/",
  "**/storybook-static/",
  "**/coverage/",
  "**/.turbo/",
  "**/generatedClient/",
  "**/out/",
  "**/node_modules/",
  "**/.wrangler/",
  "**/.vercel/",
  "**/*.json",
  "**/.wrangler/",
  "**/dist-extensions/",
  "**/*.generatedZero/",
];

export default defineConfig([
  globalIgnores(ignores),
  // ...turboConfig,
  js.configs.recommended,
  ...tsConfigs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.js", "**/*.svelte.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: [".svelte"],
        parser: tsParser,
      },
    },
  },

  ...pluginQuery.configs["flat/recommended"],

  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  eslintConfigPrettier,
  {
    rules: {
      "import-x/no-unresolved": "off",
      "import-x/no-duplicates": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          args: "all",
          argsIgnorePattern: "^_",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  // {
  //   rules: {
  //     "turbo/no-undeclared-env-vars": [
  //       "error",
  //       {
  //         allowList: ["import.meta.env.DEV", "DEV", "glob"],
  //       },
  //     ],
  //     "import/no-unresolved": "off",
  //     "import/named": "off",
  //   },
  // },
]);
