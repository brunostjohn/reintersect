import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
import ChartBar from "@lucide/svelte/icons/chart-bar";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";

export const pollSlashItem: SlashMenuItem = {
  title: m.editor_poll_title(),
  description: m.editor_poll_description(),
  alias: ["poll", "vote"],
  icon: ChartBar,
  command: ({ editor, range }) =>
    editor
      .chain()
      .focus()
      .deleteRange(range)
      .insertContent({
        type: "poll",
        attrs: {
          id: createId(),
          question: "",
          options: [
            { id: createId(), label: "" },
            { id: createId(), label: "" },
          ],
          allowMultiple: false,
          closesAt: null,
          published: false,
        },
      })
      .run(),
};
