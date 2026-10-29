<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import AgentPromptNode from "./AgentPromptNode.svelte";
  import { submitAgentPromptAt } from "./agentPromptKeymap.ts";

  const { editor, node, getPos }: NodeViewProps = $props();

  const adapter = useStoryEditorAdapter();
  const editable = editorDerived({
    editor: () => editor,
    selector: (current) => current.isEditable,
  });

  const contentHole = { "data-node-view-content": "" };

  const submit = () => {
    const pos = getPos();

    if (pos === undefined) return;

    submitAgentPromptAt({ state: editor.state, pos, ask: adapter?.ask });
  };
</script>

<NodeViewWrapper>
  <AgentPromptNode
    blockId={node.attrs[STORY_BLOCK_ID_ATTR]}
    state={node.attrs.state}
    empty={node.childCount === 0}
    editable={editable.current}
    contentAttributes={contentHole}
    onSubmit={submit}
  />
</NodeViewWrapper>
