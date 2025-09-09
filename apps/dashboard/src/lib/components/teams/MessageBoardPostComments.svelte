<script lang="ts">
  import MessageBoardPostComment from "./MessageBoardPostComment.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";

  interface Props {
    teamSlug: string;
    postId: string;
    post: ThisPostResult;
  }

  const { teamSlug, postId, post }: Props = $props();
</script>

<div class="mb-4 flex flex-col gap-2 px-1">
  {#if post?.comments}
    {#each post.comments as comment, commentIndex (comment.id)}
      <MessageBoardPostComment
        {comment}
        {teamSlug}
        {postId}
        isSecondToLastPage={commentIndex > Math.min(0, post.comments.length - 2)}
        isLastComment={commentIndex === post.comments.length - 1}
        fetchMore={() => {}}
      />
    {/each}
  {/if}
</div>
