<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { editorDerived } from "./editorDerived.svelte";

  interface Props {
    selector: (editor: Editor) => unknown;
    equals?: (previous: unknown, next: unknown) => boolean;
  }

  const { selector, equals }: Props = $props();

  let editor = $state.raw<Editor | null>(null);

  // svelte-ignore state_referenced_locally -- harness props are fixed for a test's lifetime
  const snapshot = editorDerived({ editor: () => editor, selector, equals });

  export const setEditor = (next: Editor | null) => {
    editor = next;
  };
  export const current = () => snapshot.current;
</script>
