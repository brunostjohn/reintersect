import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { useInlineEdit } from "./useInlineEdit.svelte";

interface InlineRenameTarget {
  id: string | undefined;
  title: string | null | undefined;
}

export const useInlineRename = (target: () => InlineRenameTarget) => {
  const z = useZero();

  return useInlineEdit({
    value: () => target().title,
    onCommit: (title) => {
      const { id } = target();
      if (id === undefined) return;

      z.mutate(mutators.ai.conversationTitle({ id, title }));
    },
  });
};
