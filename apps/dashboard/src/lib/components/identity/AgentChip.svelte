<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<span
  class={cn(
    "inline-flex h-4 items-center rounded-full border border-border px-1.5 pb-px text-[11px] font-medium leading-none text-muted-foreground",
    className,
  )}
>
  {agentNoun.title}
</span>
