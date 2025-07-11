// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";

import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import ts from "typescript-eslint";
import globals from "globals";
import turboConfig from "eslint-config-turbo/flat";
import importPlugin from "eslint-plugin-import";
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
];

export default defineConfig([
  globalIgnores(ignores),
  js.configs.recommended,
  ...ts.configs.recommended,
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
        parser: ts.parser,
      },
    },
  },

  ...pluginQuery.configs["flat/recommended"],
  ...turboConfig,
  importPlugin.flatConfigs.recommended,
  eslintConfigPrettier,
  {
    rules: {
      "turbo/no-undeclared-env-vars": [
        "error",
        {
          allowList: ["import.meta.env.DEV", "DEV", "glob"],
        },
      ],
      "import/no-unresolved": "off",
      "import/named": "off",
    },
  },
]);
