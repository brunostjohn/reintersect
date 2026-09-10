<script lang="ts">
  import { Button } from "@reintersect/ui";

  interface Props {
    message: string;
    onRetry: () => void;
    onClose?: () => void;
  }

  const { message, onRetry, onClose }: Props = $props();
</script>

<div class="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
  <p class="text-sm text-muted-foreground">{message}</p>
  <div class="flex items-center gap-2">
    <Button variant="outline" onclick={onRetry}>Try again</Button>
    {#if onClose}
      <Button variant="outline" aria-label="Close composer" onclick={onClose}>Close</Button>
    {/if}
  </div>
</div>
