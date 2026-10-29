<script lang="ts">
  import type { StoryEditorAdapter } from "./types.ts";
  import { untrack } from "svelte";
  import { setStoryEditorAdapter } from "./adapter.ts";
  import StoryEditorAdapterProbe from "./StoryEditorAdapterProbe.test.svelte";

  interface Props {
    adapter: StoryEditorAdapter;
    onRead: (adapter: StoryEditorAdapter | undefined) => void;
  }

  const { adapter, onRead }: Props = $props();

  setStoryEditorAdapter(untrack(() => adapter));
</script>

<StoryEditorAdapterProbe {onRead} />
