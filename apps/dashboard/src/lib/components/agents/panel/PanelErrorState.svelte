<script lang="ts">
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    onRetry: () => void;
    message?: string;
  }

  const { onRetry, message = m.agents_panel_load_failed() }: Props = $props();
</script>

<div class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center" role="alert">
  <p class="text-[13px] text-muted-foreground">{message}</p>
  <Button variant="outline" size="sm" class="h-8 gap-1.5 text-[13px]" onclick={onRetry}>
    <RotateCw />
    {m.common_actions_retry()}
  </Button>
</div>
