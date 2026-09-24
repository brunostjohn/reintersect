<script lang="ts">
  import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
  import type { MessageFeedbackApi } from "$lib/components/agents/hooks";
  import type { MessageFeedback } from "$lib/components/agents/model";
  import ThumbsDownIcon from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUpIcon from "@lucide/svelte/icons/thumbs-up";
  import { createId } from "@paralleldrive/cuid2";
  import {
    Button,
    cn,
    Drawer,
    MessageKit,
    mergeProps,
    Popover,
    Textarea,
    Tooltip,
    useIsPhone,
  } from "@reintersect/ui";
  import { onDestroy } from "svelte";

  interface Props {
    assistantMessageId: string;
    feedback?: MessageFeedback;
    api: MessageFeedbackApi;
    interactive?: boolean;
    open?: boolean;
  }

  let {
    assistantMessageId,
    feedback,
    api,
    interactive = false,
    open = $bindable(false),
  }: Props = $props();

  const isPhone = useIsPhone();

  const triggerId = $derived(`message-feedback-${assistantMessageId}`);
  const isLiked = $derived(feedback?.rating === "Up");
  const isDisliked = $derived(open || feedback?.rating === "Down");

  let reason = $state("");
  let mintedId = $state<string | undefined>();
  let baseline = $state<string | null | undefined>();

  const resolveId = () => {
    if (feedback?.id) return feedback.id;

    mintedId ??= createId();

    return mintedId;
  };

  const setRating = (rating: AgentMessageFeedbackRating, nextReason: string | null) =>
    api.set({ id: resolveId(), assistantMessageId, rating, reason: nextReason });

  const startDraft = () => {
    const recorded = feedback?.rating === "Down" ? (feedback.reason ?? "") : null;

    reason = recorded ?? "";
    baseline = recorded;
  };

  const flushDraft = () => {
    const pending = baseline;

    if (pending === undefined) return;

    const trimmed = reason.trim();

    baseline = undefined;

    if (pending === trimmed) return;

    void setRating("Down", trimmed.length > 0 ? trimmed : null);
  };

  const handleLike = () => {
    baseline = undefined;
    open = false;

    if (feedback?.rating === "Up") {
      void api.clear(feedback.id);
      return;
    }

    void setRating("Up", null);
  };

  const handleDislike = () => {
    if (open) {
      open = false;
      return;
    }

    if (feedback?.rating === "Down") {
      void api.clear(feedback.id);
      return;
    }

    open = true;
  };

  const handleSend = () => {
    open = false;
  };

  $effect(() => {
    if (!open) {
      flushDraft();
      return;
    }

    if (baseline !== undefined) return;

    startDraft();
  });

  onDestroy(flushDraft);
</script>

{#snippet reasonPanel()}
  <div class="flex flex-col gap-3">
    <div class="flex flex-col gap-1">
      <p class="text-sm font-medium">What was off?</p>
      <p class="text-xs text-muted-foreground">
        Closing records the dislike. A reason helps the agent answer better next time.
      </p>
    </div>

    <Textarea
      bind:value={reason}
      class="min-h-20 resize-none"
      placeholder="Too long, wrong tone, missed the point…"
      aria-label="Feedback reason"
    />

    <div class="flex items-center justify-end">
      <Button size="sm" class="h-10 md:h-7" onclick={handleSend}>Send</Button>
    </div>
  </div>
{/snippet}

<MessageKit.Action delayDuration={700} tooltipEnabled={interactive}>
  {#snippet tooltip()}
    <p>{isLiked ? "Remove like" : "Like"}</p>
  {/snippet}
  <Button
    variant="ghost"
    size="icon"
    class="h-8 w-8"
    aria-label="Like"
    aria-pressed={isLiked}
    onclick={handleLike}
  >
    <ThumbsUpIcon class={cn("h-4 w-4", isLiked && "fill-current text-primary")} />
  </Button>
</MessageKit.Action>

<Popover.Root bind:open>
  <Popover.Trigger id={triggerId}>
    {#snippet child({ props: popoverProps })}
      <Tooltip.Provider>
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger id={triggerId}>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...mergeProps(tooltipProps, popoverProps)}
                variant="ghost"
                size="icon"
                class="h-8 w-8"
                aria-label="Dislike"
                aria-pressed={isDisliked}
                onclick={handleDislike}
              >
                <ThumbsDownIcon class={cn("h-4 w-4", isDisliked && "fill-current text-primary")} />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          {#if interactive && !open}
            <Tooltip.Content side="top">
              <p>{isDisliked ? "Remove dislike" : "Dislike"}</p>
            </Tooltip.Content>
          {/if}
        </Tooltip.Root>
      </Tooltip.Provider>
    {/snippet}
  </Popover.Trigger>
  {#if isPhone.current}
    <Drawer.Root bind:open>
      <Drawer.Content class="max-h-[90dvh]">
        <Drawer.Title class="sr-only">Feedback on this answer</Drawer.Title>
        <div class="px-4 pb-8 pt-4">
          {@render reasonPanel()}
        </div>
      </Drawer.Content>
    </Drawer.Root>
  {:else}
    <Popover.Content class="w-80 p-3" side="bottom" align="start">
      {@render reasonPanel()}
    </Popover.Content>
  {/if}
</Popover.Root>
