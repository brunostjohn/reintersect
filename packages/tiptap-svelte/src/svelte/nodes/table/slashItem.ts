import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
import Table from "@lucide/svelte/icons/table";
import { m } from "@reintersect/copy/messages";
import { insertDefaultTable } from "./limits.ts";

export const tableSlashItem: SlashMenuItem = {
  title: m.editor_tables_slash_title(),
  description: m.editor_tables_slash_description(),
  alias: ["table", "grid", "sheet", "spreadsheet"],
  icon: Table,
  command: ({ editor, range }) => {
    editor.chain().focus().deleteRange(range).run();
    insertDefaultTable(editor);
  },
};
