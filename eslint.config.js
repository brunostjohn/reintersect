import js from "@eslint/js";
import remotionPlugin from "@remotion/eslint-plugin";
import pluginQuery from "@tanstack/eslint-plugin-query";
import { defineConfig, globalIgnores } from "eslint/config";
import expoConfig from "eslint-config-expo/flat.js";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import { importX } from "eslint-plugin-import-x";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import { configs as tsConfigs, parser as tsParser } from "typescript-eslint";
import svelteConfigDashboard from "./apps/dashboard/svelte.config.js";
import svelteConfigLanding from "./apps/landing/svelte.config.js";
import svelteConfigEffectAtomSvelte from "./packages/effect-atom-svelte/svelte.config.js";
import svelteConfigRivetkitSvelte from "./packages/rivetkit-svelte/svelte.config.js";
import svelteConfigUi from "./packages/ui/svelte.config.js";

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
  "**/*.js",
  "**/*.mjs",
  "**/packages/ui/src/lib/components/ui/**/*.svelte",
  "**/packages/ui/src/lib/components/ui/**/*.svelte.ts",
  "**/packages/ui/src/lib/components/ui/**/*.ts",
];

const wrapArrayWithFiles = (array) =>
  array.map((item) => ({
    ...item,
    files: [
      "apps/motion-videos/src/**/*.tsx",
      "**/*.svelte",
      "**/*.svelte.ts",
      "**/*.svelte.js",
      "**/*.package.json",
    ],
  }));

const wrapObjectWithFiles = (object) => ({
  ...object,
  files: [
    "apps/motion-videos/src/**/*.tsx",
    "**/*.svelte",
    "**/*.svelte.ts",
    "**/*.svelte.js",
    "**/*.package.json",
  ],
});

// biome-ignore lint/style/noDefaultExport: eslint config
export default defineConfig([
  globalIgnores(ignores),
  wrapObjectWithFiles(js.configs.recommended),
  wrapArrayWithFiles(tsConfigs.recommended),
  {
    files: ["apps/mobile/**/*.ts", "apps/mobile/**/*.tsx"],
    ignores: [
      "apps/mobile/node_modules/**/*.ts",
      "apps/mobile/node_modules/**/*.tsx",
      "apps/mobile/node_modules/**/*.js",
      "apps/mobile/node_modules/**/*.jsx",
      "apps/mobile/dist/**/*.ts",
      "apps/mobile/dist/**/*.tsx",
      "apps/mobile/dist/**/*.js",
      "apps/mobile/dist/**/*.jsx",
    ],
    ...expoConfig,
  },
  svelte.configs.recommended.map((config) => ({ files: ["**/*.svelte"], ...config })),
  {
    files: [
      "apps/motion-videos/src/**/*.tsx",
      "**/*.svelte",
      "**/*.svelte.ts",
      "**/*.svelte.js",
      "**/*.package.json",
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    files: ["apps/motion-videos/src/**/*.tsx", "**/*.package.json"],
    plugins: {
      "@remotion": remotionPlugin,
    },
    rules: remotionPlugin.configs.recommended.rules,
  },
  wrapArrayWithFiles(pluginQuery.configs["flat/recommended"]),
  wrapObjectWithFiles(importX.flatConfigs.recommended),
  wrapObjectWithFiles(importX.flatConfigs.typescript),
  wrapObjectWithFiles(eslintConfigPrettier),
  {
    files: ["apps/dashboard/src/**/*.svelte", "apps/dashboard/src/**/*.svelte.ts"],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".svelte"],
        parser: tsParser,
        svelteConfig: svelteConfigDashboard,
      },
    },
    settings: {
      svelte: {
        compileOptions: {
          postcss: {
            configFilePath: "./apps/dashboard/postcss.config.js",
          },
        },
      },
    },
  },
  {
    files: ["apps/landing/src/**/*.svelte", "apps/landing/src/**/*.svelte.ts"],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".svelte"],
        parser: tsParser,
        svelteConfig: svelteConfigLanding,
      },
    },
    settings: {
      svelte: {
        compileOptions: {
          postcss: {
            configFilePath: "./apps/landing/postcss.config.js",
          },
        },
      },
    },
  },
  {
    files: [
      "packages/effect-atom-svelte/src/**/*.svelte",
      "packages/effect-atom-svelte/src/**/*.svelte.ts",
    ],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".svelte"],
        parser: tsParser,
        svelteConfig: svelteConfigEffectAtomSvelte,
      },
    },
  },
  {
    files: [
      "packages/rivetkit-svelte/src/**/*.svelte",
      "packages/rivetkit-svelte/src/**/*.svelte.ts",
    ],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".svelte"],
        parser: tsParser,
        svelteConfig: svelteConfigRivetkitSvelte,
      },
    },
  },
  {
    files: ["packages/ui/src/**/*.svelte", "packages/ui/src/**/*.svelte.ts"],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".svelte"],
        parser: tsParser,
        svelteConfig: svelteConfigUi,
      },
    },
    settings: {
      svelte: {
        compileOptions: {
          postcss: {
            configFilePath: "./packages/ui/postcss.config.js",
          },
        },
      },
    },
  },
  {
    files: [
      "apps/motion-videos/src/**/*.tsx",
      "**/*.svelte",
      "**/*.svelte.ts",
      "**/*.svelte.js",
      "**/*.package.json",
    ],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          args: "all",
          argsIgnorePattern: "^_",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
          varsIgnorePattern: "^_",
        },
      ],
      "import-x/no-duplicates": "off",
      "import-x/no-unresolved": "off",
      "prefer-const": [
        "error",
        {
          destructuring: "all",
        },
      ],
    },
  },
]);
