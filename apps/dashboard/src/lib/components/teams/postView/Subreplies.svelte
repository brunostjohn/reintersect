<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Separator } from "@reintersect/ui";

  import Subreply from "./Subreply.svelte";

  interface Props {
    replies: NonNullable<NonNullable<ThisPostResult>["comments"][number]["replies"]>;
    handleReplySelect?: () => void;
  }

  const { replies, handleReplySelect = () => {} }: Props = $props();
</script>

{#each replies as reply (reply.id)}
  <Separator />
  <Subreply {reply} onReplySelect={handleReplySelect} />
{/each}
