<script lang="ts">
  import { createTiptap } from "./createTiptap.svelte";
  import Tiptap from "./Tiptap.svelte";

  const tiptap = createTiptap({
    type: "messages",
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }],
    },
  });

  export const focusEditor = () => tiptap.editor.view.dom.dispatchEvent(new FocusEvent("focus"));
  export const blurEditor = () => tiptap.editor.view.dom.dispatchEvent(new FocusEvent("blur"));
  export const selectText = () => tiptap.editor.commands.setTextSelection({ from: 1, to: 6 });
  export const collapseSelection = () => tiptap.editor.commands.setTextSelection(1);
</script>

<Tiptap controller={tiptap} disableLinkBubbleMenu />
