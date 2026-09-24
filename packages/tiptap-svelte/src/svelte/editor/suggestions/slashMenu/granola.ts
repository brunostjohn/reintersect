import type { ReferenceSlashCommand } from "#svelte/nodes/externalReference/providers/types.ts";
import GranolaIcon from "#svelte/nodes/externalReference/GranolaIcon.svelte";
import GranolaSearch from "./GranolaSearch.svelte";
import { granolaSearchQuery } from "./searchQueries";

export const granolaSlashCommand: ReferenceSlashCommand = {
  provider: "granola",
  item: {
    title: "Granola",
    description: "Find a Granola note",
    alias: ["granola", "note", "meeting"],
    icon: GranolaIcon,
    command: ({ editor, range }) =>
      editor.chain().focus().insertContentAt(range, "/granola ").run(),
  },
  parseQuery: granolaSearchQuery,
  available: ({ adapter, zero }) => adapter !== undefined && zero,
  Search: GranolaSearch,
};
