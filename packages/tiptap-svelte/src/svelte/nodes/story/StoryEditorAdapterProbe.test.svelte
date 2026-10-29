<script lang="ts">
  import type { StoryEditorAdapter } from "./types.ts";
  import { untrack } from "svelte";
  import { useStoryEditorAdapter } from "./adapter.ts";

  interface Props {
    onRead: (adapter: StoryEditorAdapter | undefined) => void;
  }

  const { onRead }: Props = $props();

  const adapter = useStoryEditorAdapter();

  untrack(() => onRead(adapter));
</script>
