<script lang="ts">
  import GripVertical from "@lucide/svelte/icons/grip-vertical";

  interface Props {
    label: string;
    width: number;
  }

  const { label, width }: Props = $props();
</script>

<div
  class="flex h-8 select-none items-center gap-1.5 rounded-md border border-border/70 bg-background px-2 text-xs font-semibold uppercase text-sidebar-foreground shadow-md"
  style:width="{width}px"
>
  <GripVertical class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
  <span class="min-w-0 truncate">{label}</span>
</div>
