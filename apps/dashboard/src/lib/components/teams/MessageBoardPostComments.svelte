<script lang="ts">
  import MessageBoardPostComment from "./MessageBoardPostComment.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";

  interface Props {
    post: ThisPostResult;
  }

  const { post }: Props = $props();
</script>

<div class="mb-4 flex flex-col gap-2 px-1">
  {#if post?.comments}
    {#each post.comments as comment (comment.id)}
      <MessageBoardPostComment {comment} />
    {/each}
  {/if}
</div>
