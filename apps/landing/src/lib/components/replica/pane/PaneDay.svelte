<script lang="ts">
  interface Props {
    label: string;
  }

  const { label }: Props = $props();
</script>

<div class="flex items-center gap-3 px-4 pb-1 pt-4">
  <span class="w-8 shrink-0"></span>

  <div class="flex h-5 min-w-0 flex-1 items-center gap-1.5 text-xs leading-4">
    <p class="shrink-0 font-medium text-muted-foreground">{label}</p>
    <span class="ml-1 h-px min-w-6 flex-1 bg-border/70"></span>
  </div>
</div>
