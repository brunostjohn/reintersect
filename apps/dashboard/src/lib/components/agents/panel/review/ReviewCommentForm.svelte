<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { REVIEW_COMMENT_BODY_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { untrack } from "svelte";
  import ReviewAuthor from "./ReviewAuthor.svelte";

  interface Props {
    location: string;
    initialBody?: string;
    submitLabel?: string;
    onSubmit: (body: string) => void;
    onCancel: () => void;
  }

  const {
    location,
    initialBody = "",
    submitLabel = m.agents_review_comment_submit(),
    onSubmit,
    onCancel,
  }: Props = $props();

  let body = $state(untrack(() => initialBody));

  const blank = $derived(body.trim().length === 0);

  const focusOnMount: Attachment<HTMLTextAreaElement> = (node) => {
    const frame = requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      node.setSelectionRange(node.value.length, node.value.length);
    });

    return () => cancelAnimationFrame(frame);
  };

  const submit = () => {
    if (!blank) onSubmit(body.trim());
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }

    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };
</script>

<form
  class="flex flex-col gap-2 rounded-lg border border-border bg-background p-3 shadow-sm"
  data-review-comment-form
  onsubmit={(event) => {
    event.preventDefault();
    submit();
  }}
>
  <ReviewAuthor>{location}</ReviewAuthor>
  <textarea
    bind:value={body}
    {@attach focusOnMount}
    rows="2"
    maxlength={REVIEW_COMMENT_BODY_MAX_LENGTH}
    aria-label={m.agents_review_comment_label()}
    placeholder={m.agents_review_comment_placeholder()}
    class="min-h-12 max-h-48 w-full resize-none bg-transparent [field-sizing:content] text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground md:text-[13px] md:leading-5"
    onkeydown={handleKeyDown}
  ></textarea>
  <div class="flex items-center justify-end gap-1.5">
    <Button type="button" variant="ghost" size="sm" class="h-8 text-[13px]" onclick={onCancel}>
      {m.common_actions_cancel()}
    </Button>
    <Button type="submit" size="sm" class="h-8 text-[13px]" disabled={blank}>
      {submitLabel}
    </Button>
  </div>
</form>
