<script lang="ts">
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { untrack } from "svelte";
  import { createCodeBlock } from "#svelte/nodes/codeBlock/extension.ts";

  let container: HTMLDivElement | null = $state(null);
  let visible = $state(true);
  let editor: Editor | null = null;

  export const getEditor = () => editor;
  export const hideEditor = () => {
    visible = false;
  };

  $effect(() => {
    untrack(() => {
      if (!container) return;

      editor = new Editor({
        content: {
          type: "doc",
          content: [
            {
              type: "codeBlock",
              attrs: { language: null },
              content: [{ type: "text", text: "const x = 1;" }],
            },
          ],
        },
        element: container,
        extensions: [StarterKit.configure({ codeBlock: false }), createCodeBlock(new Map())],
      });
    });

    return () => {
      untrack(() => editor?.destroy());
    };
  });

  const shouldRenderEditor = () => {
    if (visible) return true;

    // Model the browser's synchronous blur while Svelte reconciles removal of a focused editor.
    editor?.view.dispatch(editor.state.tr.setMeta("testUnmount", true));
    editor?.view.dom.dispatchEvent(new FocusEvent("blur"));
    return false;
  };
</script>

{#if shouldRenderEditor()}
  <div bind:this={container}></div>
{/if}
