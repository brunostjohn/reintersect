<script lang="ts">
  import type { MetaChipSize } from "@reintersect/connect-svelte/metaChip";
  import Bot from "@lucide/svelte/icons/bot";
  import { cn } from "@reintersect/ui/utils";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    size?: MetaChipSize;
    class?: string;
  }

  const { size = "inline", class: className }: Props = $props();

  const agentNoun = useAgentNoun();

  const ICON_SIZE_CLASS = {
    inline: "size-3.5",
    row: "size-4",
  } satisfies Record<MetaChipSize, string>;
</script>

<span
  role="img"
  aria-label={agentNoun.title}
  title={agentNoun.title}
  class={cn("inline-flex shrink-0 text-muted-foreground", ICON_SIZE_CLASS[size], className)}
>
  <Bot class="size-full" aria-hidden="true" />
</span>
