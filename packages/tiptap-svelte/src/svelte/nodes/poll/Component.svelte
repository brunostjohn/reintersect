<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { selectAfterBlock } from "#svelte/editorState/selectAfterBlock.ts";
  import { usePollDataAdapter } from "./dataAdapter";
  import LivePoll from "./LivePoll.svelte";
  import PollCard from "./PollCard.svelte";
  import PollEditor from "./PollEditor.svelte";

  const { node, editor, getPos, updateAttributes }: NodeViewProps = $props();

  const data = usePollDataAdapter();

  const attrs = $derived(node.attrs as PollAttrs);

  const exit = () => {
    const pos = getPos();
    if (pos === undefined) return;
    const transaction = editor.state.tr;
    selectAfterBlock(transaction, pos + node.nodeSize);
    editor.view.dispatch(transaction);
    editor.commands.focus();
  };
  const undo = (redo: boolean) => {
    if (redo) editor.commands.redo();
    else editor.commands.undo();
  };
  const editorProps = $derived({ onChange: updateAttributes, onExit: exit, onUndo: undo });
</script>

<NodeViewWrapper contenteditable="false" data-anchor-skip class="block-node" data-drag-handle>
  {#if attrs.published && data}
    {#key attrs.id}
      <LivePoll {data} {attrs} editor={editor.isEditable ? editorProps : undefined} />
    {/key}
  {:else if attrs.published}
    <PollCard snapshot={{ attrs, votes: [], closed: false }} />
  {:else if editor.isEditable}
    <PollEditor {attrs} {...editorProps} autoFocus={editor.isFocused && editor.isEditable} />
  {:else}
    <PollCard snapshot={{ attrs, votes: [], closed: false }} loading />
  {/if}
</NodeViewWrapper>
