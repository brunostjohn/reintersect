import type { ReferenceSlashCommand } from "#svelte/nodes/externalReference/providers/types.ts";
import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";
import LinearSearch from "./LinearSearch.svelte";
import { linearSearchQuery } from "./searchQueries";

export const linearSlashCommand: ReferenceSlashCommand = {
  provider: "linear",
  item: {
    title: "Linear",
    description: "Find a Linear issue",
    alias: ["linear", "issue"],
    icon: LinearIcon,
    command: ({ editor, range }) => editor.chain().focus().insertContentAt(range, "/linear ").run(),
  },
  parseQuery: linearSearchQuery,
  available: ({ adapter }) => adapter?.searchQueryOptions !== undefined,
  Search: LinearSearch,
};
