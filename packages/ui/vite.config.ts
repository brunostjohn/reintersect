import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { copyVitePlugin } from "@reintersect/copy/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

// Anchor generated-file paths to this config file, never the process cwd:
// config loaders (vite, svelte-check's language server, svelte-kit sync)
// execute this module from arbitrary working directories, and cwd-relative
// writes have corrupted sibling packages' src trees before.
const initTasks = async () => {
  const emojiIndexPath = new URL("./src/lib/emojiIndex.json", import.meta.url);
  const pickerIndexPath = new URL("./src/lib/emojiPickerIndex.json", import.meta.url);
  if (existsSync(emojiIndexPath) && existsSync(pickerIndexPath)) return;

  const { default: Fuse } = await import("fuse.js");
  const { emojis } = await import("@tiptap/extension-emoji");

  const index = Fuse.createIndex(["shortcodes", "tags"], emojis);
  const indexStringified = JSON.stringify(index);

  await writeFile(emojiIndexPath, indexStringified);

  const { default: emojiData } = await import("./src/lib/components/emojiPicker/emojiData.json", {
    with: { type: "json" },
  });
  const pickerIndex = Fuse.createIndex(
    ["name", "keywords", "emoticons"],
    Object.values(emojiData.emojis),
  );
  const pickerIndexStringified = JSON.stringify(pickerIndex);

  await writeFile(pickerIndexPath, pickerIndexStringified);
};

if (!(process.env.KNIP_RUNNING || process.env.VITEST)) {
  initTasks().catch((e) => {
    console.error("SOME SHIT IS FUCKED UP!", e);
    process.exit(1);
  });
}

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest-setup.ts"],
    server: { deps: { inline: ["blobatar"] } },
    watch: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ["src/**/*.test.ts"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/ui.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
    },
  },
  resolve: process.env.VITEST
    ? {
        conditions: ["browser"],
      }
    : undefined,
  plugins: [sveltekit(), copyVitePlugin()],
  build: {
    sourcemap: true,
  },
});
