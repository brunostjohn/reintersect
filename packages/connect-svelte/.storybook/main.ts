import type { StorybookConfig } from "@storybook/sveltekit";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const getAbsolutePath = (value: string) =>
  dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.svelte"],
  addons: [
    { name: getAbsolutePath("@storybook/addon-svelte-csf"), options: { legacyTemplate: true } },
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("storybook-dark-mode"),
  ],
  framework: {
    name: getAbsolutePath("@storybook/sveltekit"),
    options: { docgen: false },
  },
};

export default config;
