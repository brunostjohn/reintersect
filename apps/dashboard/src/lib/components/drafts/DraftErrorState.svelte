<script lang="ts">
  import { Button } from "@reintersect/ui";

  interface Props {
    message: string;
    onRetry: () => void;
  }

  const { message, onRetry }: Props = $props();
</script>

<div class="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
  <p class="text-sm text-muted-foreground">{message}</p>
  <Button variant="outline" onclick={onRetry}>Try again</Button>
</div>
