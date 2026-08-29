<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import StartedFromChip from "./StartedFromChip.svelte";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();
</script>

<Tooltip.Provider>
  <StartedFromChip {postId} />
</Tooltip.Provider>
