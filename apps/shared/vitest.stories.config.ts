import type { UserConfig } from "vite";
import { viteFinal } from "@storybook/addon-svelte-csf/preset";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";
import sharedConfig from "./vite.config";

const configureSvelteStories = viteFinal as unknown as (
  config: UserConfig,
  options: { legacyTemplate: boolean },
) => Promise<UserConfig>;
const config = await configureSvelteStories(sharedConfig, { legacyTemplate: true });

export default defineConfig({
  ...config,
  plugins: [...(config.plugins ?? []), svelteTesting()],
  resolve: { conditions: ["browser"] },
  test: {
    ...sharedConfig.test,
    environment: "jsdom",
    include: [".storybook/portableStories.test.ts"],
    setupFiles: ["./vitest-setup-client.ts"],
    server: { deps: { inline: true } },
  },
});
