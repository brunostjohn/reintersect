<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import StartedFromChip from "./StartedFromChip.svelte";

  interface Props {
    postId: string;
    replyId?: string;
  }

  const { postId, replyId }: Props = $props();
</script>

<Tooltip.Provider>
  <StartedFromChip {postId} {replyId} />
</Tooltip.Provider>
