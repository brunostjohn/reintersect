<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Separator } from "@reintersect/ui";
  import Subreply from "$lib/components/teams/postView/Subreply.svelte";

  interface Props {
    replies: NonNullable<QueryResultType<typeof queries.replies.replies>>[number]["replies"];
    handleReplySelect?: () => void;
    openWriteThread?: boolean;
    teamSlug: string;
    parentComment: NonNullable<QueryResultType<typeof queries.replies.replies>>[number];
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
