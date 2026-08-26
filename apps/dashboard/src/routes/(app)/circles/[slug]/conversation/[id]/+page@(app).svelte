<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { PageProps } from "./$types";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { PostSkeleton, PostView } from "$lib/components/teams/postView";
  import { useZeroQuery } from "$lib/components/zero";
  import { useNotificationRead, usePostUnreadActivity, useTitle } from "$lib/hooks";

  type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  const { data }: PageProps = $props();

  const { postId, teamSlug } = $derived(data);

  const thisPostQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug }));

  provideCircleNotificationState(() => teamMemberQuery.current?.notificationMode);

  const heldPost = { postId: "", current: null as Post | null };
  const post = $derived.by(() => {
    if (heldPost.postId !== postId) {
      heldPost.postId = postId;
      heldPost.current = null;
    }
    const current = thisPostQuery.current ?? null;
    if (current !== null) heldPost.current = current;
    return heldPost.current;
  });

  const postUnreadActivity = $derived.by(() => {
    const currentPost = thisPostQuery.current;
    if (currentPost?.id !== postId) return;

    const activityId = currentPost.feedEvent?.activitySortPath;
    return activityId ? { activityId, postId } : undefined;
  });

  useNotificationRead(() => NotificationKeys.post(postId));
  usePostUnreadActivity(() => postUnreadActivity);

  useTitle((titleStore) => {
    if (thisPostQuery.current?.title) {
      try {
        const title = contentToPlainText(thisPostQuery.current?.title as JSONContent, "title");

        titleStore.title = `${title} | ${thisPostQuery.current?.team?.emoji}${thisPostQuery.current?.team?.name} | Reintersect`;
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
  <PostView {post} {teamSlug} />
{:else if thisPostQuery?.details?.type === "complete" && !thisPostQuery.current}
  <div class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-x-hidden">
    <div class="flex h-[400px] flex-col items-center justify-center gap-2">
      <Sticker class="size-10 text-muted-foreground" />
      <p class="max-w-sm text-center text-muted-foreground">
        This post does not exist or has been deleted.
      </p>
    </div>
  </div>
{:else if !thisPostQuery.current}
  <PostSkeleton />
{/if}
