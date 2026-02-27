<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import { Separator } from "@reintersect/ui";

  import Subreply from "./Subreply.svelte";

  interface Props {
    replies: NonNullable<
      NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]["replies"]
    >;
    handleReplySelect?: () => void;
    openWriteThread?: boolean;
    teamSlug: string;
    parentComment: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
  }

  const {
    replies,
    handleReplySelect = () => {},
    openWriteThread = false,
    teamSlug,
    parentComment,
  }: Props = $props();
</script>

{#each replies as reply (reply.id)}
  <Separator />
  <Subreply
    {reply}
    onReplySelect={handleReplySelect}
    {openWriteThread}
    {teamSlug}
    {parentComment}
  />
{/each}
