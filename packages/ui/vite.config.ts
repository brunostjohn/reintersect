import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { writeFile } from "fs/promises";
import { existsSync } from "fs";

const initTasks = async () => {
  if (existsSync("./src/lib/emojiIndex.json")) return;

  const { default: Fuse } = await import("fuse.js");
  const { emojis } = await import("@tiptap/extension-emoji");

  const index = Fuse.createIndex(["shortcodes", "tags"], emojis);
  const indexStringified = JSON.stringify(index);

  await writeFile("./src/lib/emojiIndex.json", indexStringified);
};

initTasks().catch((e) => {
  console.error("SOME SHIT IS FUCKED UP!", e);
  process.exit(1);
});

export default defineConfig({
  plugins: [sveltekit()],
});
