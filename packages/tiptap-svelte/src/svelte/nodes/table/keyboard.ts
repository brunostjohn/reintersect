import type { KeyboardShortcutCommand } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { isInTable } from "@tiptap/pm/tables";
import { toast } from "svelte-sonner";
import { canGrowTableRows } from "./limits.ts";

const TABLE_LIMIT_TOAST_ID = "table-limit-reached";

export const tabToNextCell: KeyboardShortcutCommand = ({ editor }) => {
  if (!isInTable(editor.state)) return false;
  if (editor.commands.goToNextCell()) return true;
  if (canGrowTableRows(editor.state)) return editor.chain().addRowAfter().goToNextCell().run();

  toast(m.editor_tables_limit_reached(), { id: TABLE_LIMIT_TOAST_ID });

  return true;
};
