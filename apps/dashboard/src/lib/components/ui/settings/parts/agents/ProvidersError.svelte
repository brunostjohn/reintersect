<script lang="ts">
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { Button } from "@reintersect/ui";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();
</script>

<div
  class="flex min-h-56 flex-col items-center justify-center px-6 text-center"
  role="alert"
  data-testid="providers-error"
>
  <span class="mb-4 rounded-full bg-destructive/10 p-3 text-destructive" aria-hidden="true">
    <TriangleAlert class="size-5" />
  </span>
  <h4 class="font-medium">Couldn't load your providers. Try again.</h4>
  <p class="mt-1 max-w-sm text-sm text-muted-foreground">
    Your connections are still there. Check your connection and try again.
  </p>
  <Button class="mt-4" variant="outline" size="sm" onclick={onRetry}>
    <RotateCcw class="size-3.5" />
    Try again
  </Button>
</div>
