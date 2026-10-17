<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import {
    META_CHIP_ICON_CLASS,
    META_CHIP_LABEL_CLASS,
    META_CHIP_SIZE_CLASS,
    QUALIFIER_CHIP_CLASS,
  } from "@reintersect/connect-svelte/metaChip";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span class={cn(QUALIFIER_CHIP_CLASS, META_CHIP_SIZE_CLASS.row, className)}>
  <Lock class={META_CHIP_ICON_CLASS} aria-hidden="true" />
  <span class={META_CHIP_LABEL_CLASS}>{m.connect_composer_internal_badge()}</span>
</span>
