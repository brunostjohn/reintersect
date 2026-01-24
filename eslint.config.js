import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import { parser as tsParser, configs as tsConfigs } from "typescript-eslint";
import globals from "globals";
import { importX } from "eslint-plugin-import-x";
import pluginQuery from "@tanstack/eslint-plugin-query";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import reactPlugin from "eslint-plugin-react";
import hooksPlugin from "eslint-plugin-react-hooks";
import remotionPlugin from "@remotion/eslint-plugin";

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
  {
    plugins: {
      react: reactPlugin,
      "react-hooks": hooksPlugin,
    },
    languageOptions: {
      ...reactPlugin.configs.flat.recommended.languageOptions,
      parser: tsParser,
      parserOptions: {
        projectService: false,
      },
    },
    rules: {
      // wrong types 🙈
      ...reactPlugin.configs.flat.rules,
      ...hooksPlugin.configs.recommended.rules,
      // Turning off rules that are too strict or don't apply to Remotion
      "no-console": "off",
      "react/jsx-key": "off",
      "react/jsx-no-target-blank": "off",
      // In Root.tsx we encourage using fragment for just a single composition
      // since we intend to add more compositions later and you should then use a fragment.
      "react/jsx-no-useless-fragment": "off",
      // This is generally okay because on every frame, there will be a full rerender anyway!
      "react/no-array-index-key": "off",
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  {
    files: ["apps/motion-videos/src/**/*.tsx"],
    plugins: {
      "@remotion": remotionPlugin,
    },
    rules: remotionPlugin.configs.recommended.rules,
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
