<script lang="ts">
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();
</script>

<div
  class="flex min-h-56 flex-col items-center justify-center px-6 text-center"
  role="alert"
  data-testid="connections-error"
>
  <span class="mb-4 rounded-full bg-destructive/10 p-3 text-destructive" aria-hidden="true">
    <TriangleAlert class="size-5" />
  </span>
  <h4 class="font-medium">{m.settings_agents_connectors_load_failed()}</h4>
  <p class="mt-1 max-w-sm text-sm text-muted-foreground">
    {m.settings_agents_connectors_load_failed_description()}
  </p>
  <Button class="mt-4" variant="outline" size="sm" onclick={onRetry}>
    <RotateCcw class="size-3.5" />
    {m.common_actions_try_again()}
  </Button>
</div>
