<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { PlaceholderOption } from "./types";
  import { undoDepth } from "@tiptap/pm/history";
  import { createTiptap } from "./createTiptap.svelte";

  interface Props {
    placeholder: PlaceholderOption;
  }

  const { placeholder }: Props = $props();

  const tiptap = createTiptap({
    type: "comments",
    // svelte-ignore state_referenced_locally -- create-time placeholder seed
    placeholder,
  });

  const mountEditor: Attachment<HTMLElement> = (element) => {
    tiptap.attach(element);
    return () => tiptap.detach(element);
  };

  export const controller = () => tiptap;
  export const historyDepth = () => undoDepth(tiptap.editor.state);
  export const insertText = (text: string) => {
    const { editor } = tiptap;
    editor.view.dispatch(editor.state.tr.insertText(text));
  };
  export const placeholderText = () =>
    tiptap.editor.view.dom.querySelector("[data-placeholder]")?.getAttribute("data-placeholder");
</script>

<div {@attach mountEditor}></div>
