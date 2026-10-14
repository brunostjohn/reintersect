<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";

  interface Props {
    onretry?: () => void;
    class?: string;
  }

  const { onretry, class: className }: Props = $props();
</script>

<div class={cn("flex flex-col items-center gap-3 px-6 py-12 text-center", className)} role="alert">
  <CircleAlert class="size-5 text-muted-foreground" aria-hidden="true" />
  <p class="text-sm font-medium text-foreground">{m.notifications_lab_error_title()}</p>
  <Button variant="outline" size="sm" class="h-8 rounded-md text-[13px]" onclick={onretry}>
    {m.common_actions_try_again()}
  </Button>
</div>
