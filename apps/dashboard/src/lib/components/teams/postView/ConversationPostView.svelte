<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import CloudOff from "@lucide/svelte/icons/cloud-off";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { provideCallSeams } from "$lib/components/calls/block";
  import { endCall, retryCallProcessing } from "$lib/components/calls/callActions";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePermalinkHash, usePostUnreadActivity } from "$lib/hooks";
  import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
  import PostSkeleton from "./PostSkeleton.svelte";
  import PostView from "./PostView.svelte";

  type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();

  const auth = useAuthContext();

  const thisPostQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug }));
  const permalink = usePermalinkHash(() => "reply");
  usePostPrefetch(() => ({
    active: true,
    postId,
    teamId: thisPostQuery.current?.teamId,
    replyId: permalink.id ?? undefined,
    includeAgentRuns: true,
    includeEntryData: true,
    ttl: "1m",
  }));

  provideCircleNotificationState(() => teamMemberQuery.current?.notificationMode);
  provideCallSeams(() => ({
    onRetry: (callId) => void retryCallProcessing(callId),
    onEnd: (callId) => void endCall(callId),
  }));

  const heldPost = { postId: "", current: null as Post | null };
  const post = $derived.by(() => {
    if (heldPost.postId !== postId) {
      heldPost.postId = postId;
      heldPost.current = null;
    }
    const current =
      !thisPostQuery.stale && thisPostQuery.current?.id === postId ? thisPostQuery.current : null;
    if (current !== null) heldPost.current = current;
    return heldPost.current;
  });

  usePostUnreadActivity(() => ({ circleSlug: teamSlug, post: thisPostQuery.current, postId }));
</script>

{#if thisPostQuery.current && post}
  {#key `${auth.orgId}:${auth.memberId}:${post.id}`}
    <PostView {post} {teamSlug} />
  {/key}
{:else if thisPostQuery.error !== undefined}
  <div
    class="flex h-[400px] flex-col items-center justify-center gap-3"
    role="alert"
    data-conversation-load-failed=""
  >
    <CloudOff class="size-10 text-muted-foreground" />
    <p class="max-w-sm text-center text-muted-foreground">{m.circles_conversation_load_failed()}</p>
    <Button variant="outline" size="sm" onclick={() => thisPostQuery.refetch()}>
      {m.common_actions_try_again()}
    </Button>
  </div>
{:else if thisPostQuery?.details?.type === "complete" && !thisPostQuery.current}
  <div
    class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-x-hidden"
    data-conversation-not-found=""
  >
    <div class="flex h-[400px] flex-col items-center justify-center gap-2">
      <Sticker class="size-10 text-muted-foreground" />
      <p class="max-w-sm text-center text-muted-foreground">
        {m.circles_conversation_not_found()}
      </p>
    </div>
  </div>
{:else if !thisPostQuery.current}
  <PostSkeleton />
{/if}
