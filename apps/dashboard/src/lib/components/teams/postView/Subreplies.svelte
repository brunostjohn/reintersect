<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { Separator } from "@reintersect/ui";

  import Subreply from "./Subreply.svelte";

  interface Props {
    replies: NonNullable<
      NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]["replies"]
    >;
    handleReplySelect?: () => void;
    openWriteThread?: boolean;
  }

  const { replies, handleReplySelect = () => {}, openWriteThread = false }: Props = $props();
</script>

{#each replies as reply (reply.id)}
  <Separator />
  <Subreply {reply} onReplySelect={handleReplySelect} {openWriteThread} />
{/each}
