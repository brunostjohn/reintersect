<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { PageProps } from "./$types";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { m } from "@reintersect/copy/messages";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { onDestroy } from "svelte";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { provideCallSeams } from "$lib/components/calls/block";
  import { revealCallsBlock } from "$lib/components/calls/block/revealCallsBlock";
  import { endCall, retryCallProcessing } from "$lib/components/calls/callActions";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { PostSkeleton, PostView } from "$lib/components/teams/postView";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePermalinkHash, usePostUnreadActivity, useTitle } from "$lib/hooks";
  import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";

  type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  const { data }: PageProps = $props();

  const auth = useAuthContext();

  const { postId, teamSlug } = $derived(data);

  const thisPostQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug }));
  const circleConnection = useCircleConnection(() => thisPostQuery.current?.teamId);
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
  useAppStartupReady(
    () =>
      !thisPostQuery.stale &&
      (thisPostQuery.current?.id === postId ||
        thisPostQuery.complete ||
        thisPostQuery.error !== undefined),
  );

  provideCircleNotificationState(() => teamMemberQuery.current?.notificationMode);
  provideCallSeams(() => ({
    onRetry: (callId) => void retryCallProcessing(callId),
    onEnd: (callId) => void endCall(callId),
  }));

  const callRequest: { handled: string; stopReveal: () => void } = {
    handled: "",
    stopReveal: () => undefined,
  };
  const requestedCallId = $derived(page.url.searchParams.get("call"));

  $effect(() => {
    const callId = requestedCallId;
    const { current, complete } = thisPostQuery;

    if (callId === null || !current || !complete) return;
    if (callRequest.handled === `${current.id}:${callId}`) return;

    callRequest.handled = `${current.id}:${callId}`;
    callRequest.stopReveal();
    callRequest.stopReveal = revealCallsBlock({ postId: current.id, callId });
  });

  onDestroy(() => callRequest.stopReveal());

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

  useTitle((titleStore) => {
    if (thisPostQuery.current?.title) {
      try {
        const title = contentToPlainText(thisPostQuery.current?.title as JSONContent, "title");
        const counterpart = circleConnection.identity?.counterpart;

        titleStore.title = m.circles_conversation_page_title({
          title,
          emoji: counterpart ? "" : `${thisPostQuery.current?.team?.emoji}`,
          name: counterpart?.displayName ?? `${thisPostQuery.current?.team?.name}`,
        });
      } catch {
        // Title generation is best-effort; leave the existing title unchanged on malformed content.
      }
    }
  });
</script>

<!-- <button
  onclick={() => history.back()}
  class="text-muted-foreground hover:text-primary mb-4 flex items-center text-sm transition-all"
>
  <ChevronLeft class="size-4" />Go back
</button> -->

{#if thisPostQuery.current && post}
  {#key `${auth.orgId}:${auth.memberId}:${post.id}`}
    <PostView {post} {teamSlug} />
  {/key}
{:else if thisPostQuery?.details?.type === "complete" && !thisPostQuery.current}
  <div class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-x-hidden">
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
