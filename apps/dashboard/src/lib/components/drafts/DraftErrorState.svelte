<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
    <Button variant="outline" onclick={onRetry}>{m.common_actions_try_again()}</Button>
    {#if onClose}
      <Button variant="outline" aria-label={m.common_a11y_close_composer()} onclick={onClose}
        >{m.common_actions_close()}</Button
      >
    {/if}
  </div>
</div>
