<script lang="ts">
  interface Props {
    label: string;
  }

  const { label }: Props = $props();
</script>

<div
  class="flex h-8 max-w-60 select-none items-center rounded-md border border-border/70 bg-background px-2.5 text-[13px] font-medium text-foreground shadow-md tabular-nums"
>
  <span class="truncate">{label}</span>
</div>
