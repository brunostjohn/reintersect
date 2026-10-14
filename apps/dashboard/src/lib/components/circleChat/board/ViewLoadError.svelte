<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";

  interface Props {
    message: string;
    onretry: () => void;
    class?: string;
  }

  const { message, onretry, class: className }: Props = $props();
</script>

<div
  role="alert"
  class={cn(
    "flex h-full min-h-0 flex-col items-center justify-center gap-3 px-6 py-16 text-center",
    className,
  )}
  data-view-load-error=""
>
  <CircleAlert class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  <p class="max-w-xs text-pretty text-[13px] leading-5 text-muted-foreground">{message}</p>
  <Button variant="outline" size="sm" class="h-8 text-[13px]" onclick={onretry}>
    {m.common_actions_retry()}
  </Button>
</div>
