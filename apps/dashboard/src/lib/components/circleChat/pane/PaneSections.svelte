<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { CallsBlock } from "$lib/components/calls/block";
  import PostImportOrigin from "$lib/components/chatArchive/PostImportOrigin.svelte";
  import AppConversationNotice from "$lib/components/teams/postView/AppConversationNotice.svelte";
  import { AgentRunsBlock } from "$lib/components/teams/postView/agentRuns";
  import { PostResources } from "$lib/components/teams/postView/resources";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    id?: string;
  }

  const { post, teamSlug, id }: Props = $props();
</script>

<div
  {id}
  class="flex min-w-0 flex-col gap-1 [&:not(:has(>*))]:hidden [&>*]:!mt-0"
  data-circle-pane-sections=""
>
  <AppConversationNotice {post} />
  <PostResources postId={post.id} />
  <AgentRunsBlock postId={post.id} teamId={post.teamId} />
  <CallsBlock postId={post.id} teamId={post.teamId} {teamSlug} />
  <PostImportOrigin postId={post.id} {teamSlug} />
</div>
