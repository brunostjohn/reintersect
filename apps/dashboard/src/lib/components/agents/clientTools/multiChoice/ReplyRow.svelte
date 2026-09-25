<script lang="ts">
  import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { EASE, type MultiChoiceReply } from "./lib";

  interface Props {
    choice: MultiChoiceReply;
    replyIndex: number;
    isSelected: boolean;
    disabled: boolean;
    onSelect: () => void;
  }

  const { choice, replyIndex, isSelected, disabled, onSelect }: Props = $props();
</script>

<button
  type="button"
  {disabled}
  class={cn(
    "group flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left",
    EASE,
    isSelected ? "bg-muted/70 dark:bg-muted/50" : "hover:bg-muted/70 dark:hover:bg-muted/50",
  )}
  onclick={onSelect}
>
  <span
    class="bg-muted border border-muted-foreground/20 text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-sm tabular-nums"
  >
    {replyIndex + 1}
  </span>
  <span class="min-w-0 flex-1 text-sm leading-6">
    <span class="font-medium">{choice.reply}</span>
    {#if choice.recommended}
      <span
        class="bg-muted dark:bg-muted/60 text-muted-foreground ring-card-foreground/10 mx-0.5 inline-flex items-center rounded-full px-2 py-0.5 align-middle text-xs font-medium ring-1 leading-none"
      >
        {m.agents_multi_choice_recommended()}
      </span>
    {/if}
    <span class="text-muted-foreground">{choice.replySubtitle}</span>
  </span>
  <ArrowRightIcon
    class={cn(
      "text-muted-foreground mr-2 size-4 shrink-0 transition-opacity duration-150 ml-auto",
      isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
    )}
  />
</button>
