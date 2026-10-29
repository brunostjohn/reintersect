<script lang="ts">
  import type { Editor, JSONContent } from "@tiptap/core";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { isStoryHistoryMarkerNode, storyHistoryTail } from "./storyHistoryEntries";

  interface Props {
    editor: Editor | null;
    onchange: (blocks: ReadonlyArray<JSONContent> | null) => void;
  }

  const { editor, onchange }: Props = $props();

  const historyOf = (current: Editor) =>
    Array.map(
      storyHistoryTail(current.state.doc.children, (node) =>
        isStoryHistoryMarkerNode(node.type.name, node.attrs.kind),
      ),
      (node): JSONContent => node.toJSON(),
    );

  $effect(() => {
    if (editor === null) return;

    const current = editor;
    const published = { signature: "" };
    const publish = () => {
      const blocks = historyOf(current);
      const signature = JSON.stringify(blocks);

      if (signature === published.signature) return;

      published.signature = signature;
      onchange(blocks);
    };

    untrack(publish);
    current.on("update", publish);

    return () => {
      current.off("update", publish);
      onchange(null);
    };
  });
</script>
