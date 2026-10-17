<script lang="ts">
  import {
    META_CHIP_LABEL_CLASS,
    META_CHIP_SIZE_CLASS,
    type MetaChipSize,
    QUALIFIER_CHIP_CLASS,
  } from "@reintersect/connect-svelte/metaChip";
  import { cn } from "@reintersect/ui/utils";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    size?: MetaChipSize;
    class?: string;
  }

  const { size = "inline", class: className }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<span class={cn(QUALIFIER_CHIP_CLASS, META_CHIP_SIZE_CLASS[size], className)}>
  <span class={META_CHIP_LABEL_CLASS}>{agentNoun.title}</span>
</span>
