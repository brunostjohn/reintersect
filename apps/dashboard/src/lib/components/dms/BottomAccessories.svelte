<script lang="ts">
  import type { Tiptap } from "../ui";

  interface Props {
    editorRef: ReturnType<typeof Tiptap> | null;
  }

  const { editorRef }: Props = $props();
</script>
