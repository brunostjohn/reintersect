<script lang="ts">
  import type { ReviewComment } from "./types.ts";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import ReviewAuthor from "./ReviewAuthor.svelte";
  import ReviewCommentForm from "./ReviewCommentForm.svelte";
  import { lineLabel } from "./reviewPrompt";

  interface Props {
    comment: ReviewComment;
    onUpdate: (body: string) => void;
    onRemove: () => void;
  }

  const { comment, onUpdate, onRemove }: Props = $props();

  let editing = $state(false);

  const location = $derived(m.agents_review_comment_location({ line: lineLabel(comment) }));
</script>

{#if editing}
  <ReviewCommentForm
    {location}
    initialBody={comment.body}
    submitLabel={m.common_actions_save()}
    onSubmit={(body) => {
      onUpdate(body);
      editing = false;
    }}
    onCancel={() => (editing = false)}
  />
{:else}
  <article
    class="group/comment flex flex-col gap-1.5 rounded-lg border border-border bg-background p-3"
    data-review-comment={comment.id}
  >
    <div class="flex items-center gap-1">
      <div class="min-w-0 flex-1"><ReviewAuthor>{location}</ReviewAuthor></div>
      <Button
        variant="ghost"
        size="icon"
        class="size-7 shrink-0 text-muted-foreground hover:text-foreground"
        aria-label={m.agents_review_comment_edit()}
        onclick={() => (editing = true)}
      >
        <Pencil class="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="size-7 shrink-0 text-muted-foreground hover:text-destructive"
        aria-label={m.agents_review_comment_remove()}
        onclick={onRemove}
      >
        <Trash2 class="size-3.5" />
      </Button>
    </div>
    <p class="whitespace-pre-wrap break-words text-[13px] leading-5 text-foreground">
      {comment.body}
    </p>
    <p class="text-xs text-muted-foreground">{m.agents_review_comment_queued()}</p>
  </article>
{/if}
