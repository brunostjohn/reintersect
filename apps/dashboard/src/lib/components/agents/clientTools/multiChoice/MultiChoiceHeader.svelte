<script lang="ts">
  import type { MultiChoiceQuestion } from "./lib";
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import XIcon from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    question: MultiChoiceQuestion | undefined;
    activeIndex: number;
    questionCount: number;
    isResolving: boolean;
    isAdvancing: boolean;
    onPrevious: () => void;
    onNext: () => void;
    onClose: () => void;
  }

  const {
    question,
    activeIndex,
    questionCount,
    isResolving,
    isAdvancing,
    onPrevious,
    onNext,
    onClose,
  }: Props = $props();
</script>

<div class="flex items-start gap-3 px-3 pt-2.5 pb-2">
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <p class="text-base font-semibold tracking-tight">{question?.title}</p>
    {#if question?.subtitle}
      <p class="text-muted-foreground text-sm">{question.subtitle}</p>
    {/if}
    {#if question?.multiSelect}
      <p class="text-muted-foreground text-[13px]">{m.agents_multi_choice_multi_select_hint()}</p>
    {/if}
  </div>
  <div class="text-muted-foreground -mr-1 flex shrink-0 items-center gap-1">
    {#if questionCount > 1}
      <Button
        variant="ghost"
        size="icon"
        class="size-7 [@media(pointer:coarse)]:size-9 rounded-full"
        aria-label={m.agents_multi_choice_previous_question()}
        disabled={isAdvancing || activeIndex === 0}
        onclick={onPrevious}
      >
        <ChevronLeftIcon class="size-4" />
      </Button>
      <span class="text-sm tabular-nums"
        >{m.common_counts_position({ current: activeIndex + 1, total: questionCount })}</span
      >
      <Button
        variant="ghost"
        size="icon"
        class="size-7 [@media(pointer:coarse)]:size-9 rounded-full"
        aria-label={m.agents_multi_choice_next_question()}
        disabled={isAdvancing || activeIndex === questionCount - 1}
        onclick={onNext}
      >
        <ChevronRightIcon class="size-4" />
      </Button>
    {/if}
    <Button
      variant="ghost"
      size="icon"
      class="size-7 rounded-full"
      aria-label={m.agents_multi_choice_skip_all()}
      disabled={isResolving}
      onclick={onClose}
    >
      <XIcon class="size-4" />
    </Button>
  </div>
</div>
