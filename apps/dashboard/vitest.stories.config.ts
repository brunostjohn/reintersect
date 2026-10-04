import type { UserConfig } from "vite";
import { viteFinal } from "@storybook/addon-svelte-csf/preset";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";
import dashboardConfig from "./vite.config";

const configureSvelteStories = viteFinal as unknown as (
  config: UserConfig,
  options: { legacyTemplate: boolean },
) => Promise<UserConfig>;
const config = await configureSvelteStories(dashboardConfig, { legacyTemplate: true });

export default defineConfig({
  ...config,
  plugins: [...(config.plugins ?? []), svelteTesting()],
  test: {
    ...dashboardConfig.test,
    projects: undefined,
    include: [".storybook/portableStories.test.ts", ".storybook/portableStories.connect.test.ts"],
    setupFiles: ["./vitest-setup-client.ts", "./.storybook/portableStoriesSetup.ts"],
    server: { deps: { inline: true } },
  },
});
