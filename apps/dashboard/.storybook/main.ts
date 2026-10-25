import type { StorybookConfig } from "@storybook/sveltekit";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const getAbsolutePath = (value: string) => {
  const require = createRequire(import.meta.url);

  return dirname(require.resolve(join(value, "package.json")));
};

const config: StorybookConfig = {
  stories: [
    "../src/**/*.stories.@(js|ts|svelte)",
    "../../../packages/tiptap-svelte/src/svelte/nodes/poll/*.stories.svelte",
    "../../../packages/passport-svelte/src/**/*.stories.svelte",
  ],
  addons: [
    { name: getAbsolutePath("@storybook/addon-svelte-csf"), options: { legacyTemplate: true } },
    getAbsolutePath("@storybook/addon-docs"),
    getAbsolutePath("storybook-dark-mode"),
  ],
  framework: {
    name: getAbsolutePath("@storybook/sveltekit"),
    options: { docgen: false },
  },
  features: { changeDetection: false },
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: [
      ...(viteConfig.plugins?.filter(
        (plugin) => !(plugin && "name" in plugin) || plugin.name !== "vite-plugin-partytown",
      ) ?? []),
      {
        name: "storybook:auth-fixtures",
        enforce: "post",
        config: () => ({
          resolve: {
            alias: {
              "$app/forms": join(import.meta.dirname, "spaForms.ts"),
              "$lib/authClient": join(import.meta.dirname, "authClient.ts"),
            },
          },
          server: { fs: { allow: [join(import.meta.dirname, "..", "..", "..")] } },
        }),
        configResolved: (resolvedConfig) => {
          resolvedConfig.optimizeDeps.entries = [
            ".storybook/preview.ts",
            "src/**/*.stories.{js,ts,svelte}",
            "../../packages/tiptap-svelte/src/svelte/nodes/poll/*.stories.svelte",
            "../../packages/passport-svelte/src/**/*.stories.svelte",
          ];
        },
      },
    ],
    optimizeDeps: {
      ...viteConfig.optimizeDeps,
      exclude: [...(viteConfig.optimizeDeps?.exclude ?? []), "@storybook/svelte"],
    },
  }),
};

export default config;
