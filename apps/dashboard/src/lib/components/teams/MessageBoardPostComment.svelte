<script lang="ts">
  import { Avatar, cn } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import { useIntersectionObserver } from "runed";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import { useSession, useTimestamp } from "$lib/hooks";
  import OwnCommentDropdown from "./OwnCommentDropdown.svelte";
  import MessageBoardPostCommentActions from "./MessageBoardPostCommentActions.svelte";
  import MessageBoardPostCommentReactionList from "./MessageBoardPostCommentReactionList.svelte";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    comment: ThisPostResult["comments"][number];
    teamSlug: string;
    postId: string;
    isSecondToLastPage: boolean;
    isLastComment: boolean;
    fetchMore: () => void;
  }

  const { comment, teamSlug, postId, isSecondToLastPage, isLastComment, fetchMore }: Props =
    $props();

  let containerDiv = $state<HTMLDivElement | null>(null);
  let isVisible = $state(false);

  useIntersectionObserver(
    () => containerDiv,
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      isVisible = entry.isIntersecting;

      if (isVisible && isLastComment && !isSecondToLastPage) {
        fetchMore();
      }
    }
  );

  const session = useSession();
  const isOwnComment = $derived(session?.user?.id === comment.author?.user?.id);

  const timestamp = useTimestamp(() => ({
    time: new Date(comment.createdAt),
    element: containerDiv!,
  }));
</script>

<div class={cn("flex items-start gap-2 px-4 py-2")} bind:this={containerDiv}>
  <Avatar.Root class="my-1">
    <Avatar.Image class="" src={wrapApollo(comment.author?.user?.image)} />
    <Avatar.Fallback class="">
      {comment.author?.user?.firstName?.[0]}{comment.author?.user?.lastName?.[0]}
    </Avatar.Fallback>
  </Avatar.Root>
  <div class="flex w-full flex-col">
    <div class="flex w-full flex-row justify-between">
      <p class="my-auto text-xs font-semibold">
        {comment.author?.user?.firstName}
        {comment.author?.user?.lastName}
      </p>
      <div class="flex items-center gap-2">
        <p class="text-muted-foreground text-xs">
          {timestamp.time}
        </p>
        {#if isOwnComment}
          <OwnCommentDropdown {comment} {teamSlug} {postId} />
        {/if}
      </div>
    </div>
    <div>
      {#key comment.content}
        <Tiptap
          json={comment.content as JSONContent}
          editable={false}
          autofocus={false}
          type="comments"
        />
      {/key}
    </div>
    <div class="relative -left-1 mt-1 flex flex-wrap items-center gap-1">
      <MessageBoardPostCommentActions {comment} {postId} {teamSlug} />
      <MessageBoardPostCommentReactionList {comment} {postId} {teamSlug} />
    </div>
  </div>
</div>
