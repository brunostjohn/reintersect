<script lang="ts">
  import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
  import { cn } from "@reintersect/ui/utils";
  import { EASE, type MultiChoiceReply } from "./lib";
  import ReplyBody from "./ReplyBody.svelte";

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
  <ReplyBody {choice} {replyIndex} />
  <ArrowRightIcon
    class={cn(
      "text-muted-foreground mr-2 size-4 shrink-0 transition-opacity duration-150 ml-auto",
      isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
    )}
  />
</button>
