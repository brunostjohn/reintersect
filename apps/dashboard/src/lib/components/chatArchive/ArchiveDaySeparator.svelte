<script lang="ts">
  import { formatArchiveDay } from "./archiveGrouping";

  interface Props {
    createdAt: number;
  }

  const { createdAt }: Props = $props();

  const label = $derived(formatArchiveDay({ createdAt, now: Date.now() }));
</script>

<div class="flex items-center gap-3 px-4 pb-1 pt-6">
  <div class="h-px flex-1 bg-border/70" aria-hidden="true"></div>
  <p class="text-[11px] font-medium leading-none text-muted-foreground">{label}</p>
  <div class="h-px flex-1 bg-border/70" aria-hidden="true"></div>
</div>
