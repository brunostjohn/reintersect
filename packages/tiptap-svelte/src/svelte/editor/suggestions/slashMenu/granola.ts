import type { ReferenceSlashCommand } from "#svelte/nodes/externalReference/providers/types.ts";
import { m } from "@reintersect/copy/messages";
import GranolaIcon from "#svelte/nodes/externalReference/GranolaIcon.svelte";
import GranolaSearch from "./GranolaSearch.svelte";
import { granolaSearchQuery } from "./searchQueries";

export const granolaSlashCommand: ReferenceSlashCommand = {
  provider: "granola",
  item: {
    title: m.editor_references_granola_provider_label(),
    description: m.editor_slash_granola_description(),
    alias: ["granola", "note", "meeting"],
    icon: GranolaIcon,
    command: ({ editor, range }) =>
      editor.chain().focus().insertContentAt(range, "/granola ").run(),
  },
  parseQuery: granolaSearchQuery,
  available: ({ adapter, zero }) => adapter !== undefined && zero,
  Search: GranolaSearch,
};
