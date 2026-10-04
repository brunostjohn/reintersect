<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import {
    META_CHIP_LABEL_CLASS,
    META_CHIP_SIZE_CLASS,
    type MetaChipSize,
    QUALIFIER_CHIP_CLASS,
  } from "./metaChip";

  interface Props {
    size?: MetaChipSize;
    class?: string;
  }

  const { size = "inline", class: className }: Props = $props();
</script>

<span class={cn(QUALIFIER_CHIP_CLASS, META_CHIP_SIZE_CLASS[size], className)}>
  <span class={META_CHIP_LABEL_CLASS}>{m.circles_apps_app_chip()}</span>
</span>
