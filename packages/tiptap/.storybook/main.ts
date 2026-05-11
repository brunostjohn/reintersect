import type { StorybookConfig } from "@storybook/react-native-web-vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * This function is used to resolve the absolute path of a package.
 * It is needed in projects that use Yarn PnP or are set up within a monorepo.
 */
function getAbsolutePath(value: string) {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}

const VIRTUAL_MODULE_PREFIX = "virtual-module:";

const config: StorybookConfig = {
  stories: [
    "../src/**/*.mdx",
    process.env.SVELTE_STORYBOOK
      ? "../src/**/*.stories.@(svelte)"
      : "../src/**/*.stories.@(js|jsx|mjs|ts|tsx)",
  ],
  addons: [
    { name: getAbsolutePath("@storybook/addon-svelte-csf"), options: { legacyTemplate: true } },
    getAbsolutePath("@chromatic-com/storybook"),
    getAbsolutePath("@storybook/addon-vitest"),
    getAbsolutePath("@storybook/addon-a11y"),
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("storybook-dark-mode"),
  ],
  framework: process.env.SVELTE_STORYBOOK
    ? {
        name: getAbsolutePath("@storybook/sveltekit"),
        options: {},
      }
    : getAbsolutePath("@storybook/react-native-web-vite"),
  viteFinal: (config) => ({
    ...config,
    optimizeDeps: {
      ...config.optimizeDeps,
      rolldownOptions: {
        ...config.optimizeDeps?.rolldownOptions,
        plugins: [
          ...((config.optimizeDeps?.rolldownOptions?.plugins as any[]) ?? []),
          {
            name: "storybook:svelte-dep-scan-resolve",
            resolveId(source: string, importer: string | undefined) {
              if (!(source.endsWith(".svelte") && importer && source.startsWith("."))) {
                return;
              }
              if (importer.startsWith(VIRTUAL_MODULE_PREFIX)) {
                const realPath = importer.slice(VIRTUAL_MODULE_PREFIX.length).replace(/\?.*$/, "");
                return {
                  id: resolve(dirname(realPath), source),
                  external: true,
                };
              }
            },
          },
        ],
      },
    },
  }),
};
export default config;
