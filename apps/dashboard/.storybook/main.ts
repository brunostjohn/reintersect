import type { StorybookConfig } from "@storybook/sveltekit";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const getAbsolutePath = (value: string) => {
  const require = createRequire(import.meta.url);

  return dirname(require.resolve(join(value, "package.json")));
};

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(js|ts|svelte)"],
  addons: [
    { name: getAbsolutePath("@storybook/addon-svelte-csf"), options: { legacyTemplate: true } },
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("storybook-dark-mode"),
  ],
  framework: {
    name: getAbsolutePath("@storybook/sveltekit"),
    options: {},
  },
};

export default config;
