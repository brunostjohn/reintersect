import type { ReferenceSlashCommand } from "#svelte/nodes/externalReference/providers/types.ts";
import { m } from "@reintersect/copy/messages";
import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";
import LinearSearch from "./LinearSearch.svelte";
import { linearSearchQuery } from "./searchQueries";

export const linearSlashCommand: ReferenceSlashCommand = {
  provider: "linear",
  item: {
    title: m.editor_references_linear_provider_label(),
    description: m.editor_slash_linear_description(),
    alias: ["linear", "issue"],
    icon: LinearIcon,
    command: ({ editor, range }) => editor.chain().focus().insertContentAt(range, "/linear ").run(),
  },
  parseQuery: linearSearchQuery,
  available: ({ adapter }) => adapter?.searchQueryOptions !== undefined,
  Search: LinearSearch,
};
