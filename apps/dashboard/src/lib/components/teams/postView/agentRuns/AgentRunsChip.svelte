<script lang="ts">
  import Bot from "@lucide/svelte/icons/bot";
  import { cn } from "@reintersect/ui/utils";
  import { EXECUTE_CONVERSATIONS_CHIP_LIMIT } from "@reintersect/zero/helpers";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    count: number;
    class?: string;
  }

  const { count, class: className }: Props = $props();

  const agentNoun = useAgentNoun();

  const display = $derived(
    count >= EXECUTE_CONVERSATIONS_CHIP_LIMIT
      ? `${EXECUTE_CONVERSATIONS_CHIP_LIMIT - 1}+`
      : `${count}`,
  );
  const noun = $derived(count === 1 ? agentNoun.lower : agentNoun.lowerPlural);
</script>

<div
  class={cn(
    "flex shrink-0 select-none items-center gap-1 text-nowrap text-sm text-muted-foreground",
    className
  )}
  {...testIdProps("agentRunsChip")}
>
  <Bot class="size-3.5" aria-hidden="true" />
  <span>{display} {noun}</span>
</div>
