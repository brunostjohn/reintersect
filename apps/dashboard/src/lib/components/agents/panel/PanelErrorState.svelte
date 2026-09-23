<script lang="ts">
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { Button } from "@reintersect/ui";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();
</script>

<div class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center" role="alert">
  <p class="text-[13px] text-muted-foreground">Couldn't load the panel.</p>
  <Button variant="outline" size="sm" class="h-8 gap-1.5 text-[13px]" onclick={onRetry}>
    <RotateCw />
    Retry
  </Button>
</div>
