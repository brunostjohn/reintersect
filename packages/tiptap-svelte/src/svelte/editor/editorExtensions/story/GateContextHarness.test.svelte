<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { useGateContext } from "./gateContext.svelte";

  let editor = $state.raw<Editor | null>(null);

  const context = useGateContext(() => editor);

  export const setEditor = (next: Editor | null) => {
    editor = next;
  };
  export const gate = () => context.gate;
</script>
