<script lang="ts">
  import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
  import type { MessageFeedbackApi } from "$lib/components/agents/hooks";
  import type { MessageFeedback } from "$lib/components/agents/model";
  import ThumbsDownIcon from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUpIcon from "@lucide/svelte/icons/thumbs-up";
  import { createId } from "@paralleldrive/cuid2";
  import { Button, cn, MessageKit, Popover, Textarea, Tooltip } from "@reintersect/ui";

  interface Props {
    assistantMessageId: string;
    feedback?: MessageFeedback;
    api: MessageFeedbackApi;
    interactive?: boolean;
  }

  const { assistantMessageId, feedback, api, interactive = false }: Props = $props();

  let reasonOpen = $state(false);
  let reason = $state("");
  let mintedId = $state<string | undefined>();

  const resolveId = () => {
    if (feedback?.id) return feedback.id;

    mintedId ??= createId();

    return mintedId;
  };

  const setRating = (rating: AgentMessageFeedbackRating, nextReason: string | null) =>
    api.set({ id: resolveId(), assistantMessageId, rating, reason: nextReason });

  const handleLike = () => {
    reasonOpen = false;

    if (feedback?.rating === "Up") {
      void api.clear(feedback.id);
      return;
    }

    void setRating("Up", null);
  };

  const handleDislike = () => {
    if (feedback?.rating === "Down") {
      reasonOpen = false;
      void api.clear(feedback.id);
      return;
    }

    void setRating("Down", feedback?.reason ?? null);

    reason = feedback?.reason ?? "";
    reasonOpen = true;
  };

  const handleSubmitReason = () => {
    const trimmed = reason.trim();

    void setRating("Down", trimmed.length > 0 ? trimmed : null);

    reasonOpen = false;
  };
</script>

<MessageKit.Action delayDuration={700} tooltipEnabled={interactive}>
  {#snippet tooltip()}
    <p>{feedback?.rating === "Up" ? "Remove like" : "Like"}</p>
  {/snippet}
  <Button
    variant="ghost"
    size="icon"
    class="h-8 w-8"
    aria-label="Like"
    aria-pressed={feedback?.rating === "Up"}
    onclick={handleLike}
  >
    <ThumbsUpIcon class={cn("h-4 w-4", feedback?.rating === "Up" && "fill-current text-primary")} />
  </Button>
</MessageKit.Action>

<Popover.Root bind:open={reasonOpen}>
  <Popover.Trigger>
    {#snippet child({ props: popoverProps })}
      <Tooltip.Provider>
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...popoverProps}
                {...tooltipProps}
                variant="ghost"
                size="icon"
                class="h-8 w-8"
                aria-label="Dislike"
                aria-pressed={feedback?.rating === "Down"}
                onclick={handleDislike}
              >
                <ThumbsDownIcon
                  class={cn(
                    "h-4 w-4",
                    feedback?.rating === "Down" && "fill-current text-primary",
                  )}
                />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          {#if interactive}
            <Tooltip.Content side="top">
              <p>{feedback?.rating === "Down" ? "Remove dislike" : "Dislike"}</p>
            </Tooltip.Content>
          {/if}
        </Tooltip.Root>
      </Tooltip.Provider>
    {/snippet}
  </Popover.Trigger>
  {#if reasonOpen}
    <Popover.Content class="w-80 p-3" side="top" align="start">
      <p class="text-sm font-medium">What went wrong?</p>
      <p class="text-muted-foreground mt-0.5 text-xs">Optional. Your dislike is already saved.</p>
      <Textarea
        bind:value={reason}
        class="mt-2 min-h-20 text-sm"
        placeholder="Tell us more..."
        aria-label="Feedback reason"
      />
      <div class="mt-2 flex justify-end">
        <Button size="sm" class="h-8 text-sm md:h-7" onclick={handleSubmitReason}>Send</Button>
      </div>
    </Popover.Content>
  {/if}
</Popover.Root>
