<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();
</script>

<div class="flex items-center gap-3 px-4 py-4 sm:px-5" role="alert">
  <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
  <p class="min-w-0 flex-1 text-[13px] text-muted-foreground">
    {m.settings_agents_circle_agent_model_load_failed()}
  </p>
  <Button variant="outline" size="sm" class="shrink-0" onclick={onRetry}>
    <RotateCcw class="size-3.5" aria-hidden="true" />
    {m.common_actions_try_again()}
  </Button>
</div>
