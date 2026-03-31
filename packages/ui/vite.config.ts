import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

const initTasks = async () => {
  if (existsSync("./src/lib/emojiIndex.json") && existsSync("./src/lib/emojiPickerIndex.json"))
    return;

  const { default: Fuse } = await import("fuse.js");
  const { emojis } = await import("@tiptap/extension-emoji");

  const index = Fuse.createIndex(["shortcodes", "tags"], emojis);
  const indexStringified = JSON.stringify(index);

  await writeFile("./src/lib/emojiIndex.json", indexStringified);

  const { default: emojiData } = await import("./src/lib/components/emojiPicker/emojiData.json", {
    with: { type: "json" },
  });
  const pickerIndex = Fuse.createIndex(
    ["name", "keywords", "emoticons"],
    Object.values(emojiData.emojis),
  );
  const pickerIndexStringified = JSON.stringify(pickerIndex);

  await writeFile("./src/lib/emojiPickerIndex.json", pickerIndexStringified);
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
    watch: false,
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
  plugins: [sveltekit()],
  build: {
    sourcemap: true,
  },
});
