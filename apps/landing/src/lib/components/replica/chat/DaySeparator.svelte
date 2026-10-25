<script lang="ts">
  import Grow from "$lib/components/replica/base/Grow.svelte";
  import { arrivalOpen, arrivalStyle } from "$lib/components/replica/base/motion";

  interface Props {
    label: string;
    progress: number;
  }

  const { label, progress }: Props = $props();
</script>

<Grow progress={arrivalOpen(progress)}>
  <div
    class="flex items-center gap-3 px-4 pb-1 pt-4"
    style={arrivalStyle(progress)}
    data-chat-day=""
  >
    <span class="w-8 shrink-0" aria-hidden="true"></span>

    <div class="flex h-5 min-w-0 flex-1 items-center gap-1.5 text-xs leading-4">
      <p class="shrink-0 font-medium text-muted-foreground">{label}</p>
      <span aria-hidden="true" class="ml-1 h-px min-w-6 flex-1 bg-border/70"></span>
    </div>
  </div>
</Grow>
