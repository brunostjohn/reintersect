import type { UserConfig } from "vite";
import { viteFinal } from "@storybook/addon-svelte-csf/preset";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";
import packageConfig from "./vitest.config";

const configureSvelteStories = viteFinal as unknown as (
  config: UserConfig,
  options: { legacyTemplate: boolean },
) => Promise<UserConfig>;
const config = await configureSvelteStories(packageConfig, { legacyTemplate: true });

export default defineConfig({
  ...config,
  plugins: [...(config.plugins ?? []), svelteTesting()],
  resolve: { conditions: ["browser"] },
  test: {
    ...packageConfig.test,
    projects: undefined,
    environment: "jsdom",
    include: [".storybook/portableStories.test.ts"],
    setupFiles: ["./vitest-setup-client.ts"],
    server: { deps: { inline: true } },
  },
});
