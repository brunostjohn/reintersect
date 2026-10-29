<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import StoryTitleNode from "./StoryTitleNode.svelte";

  const { editor, node, updateAttributes }: NodeViewProps = $props();

  const editable = editorDerived({
    editor: () => editor,
    selector: (current) => current.isEditable,
  });

  const contentHole = { "data-node-view-content": "" };
</script>

<NodeViewWrapper>
  <StoryTitleNode
    emoji={node.attrs.emoji}
    empty={node.childCount === 0}
    editable={editable.current}
    contentAttributes={contentHole}
    onEmojiPick={(emoji) => updateAttributes({ emoji })}
  />
</NodeViewWrapper>
