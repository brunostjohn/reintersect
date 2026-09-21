import type { SlashMenuItem } from "./types";
import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";

export const linearSearchQuery = (query: string) =>
  /^linear(?: +(.*))?$/iu.exec(query)?.[1] ?? (query.toLowerCase() === "linear" ? "" : undefined);

export const linearSearchCommand: SlashMenuItem = {
  title: "Linear",
  description: "Find a Linear issue",
  alias: ["linear", "issue"],
  icon: LinearIcon,
  command: ({ editor, range }) => editor.chain().focus().insertContentAt(range, "/linear ").run(),
};
