<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";

  interface Props {
    message: string;
    framed?: boolean;
    divided?: boolean;
    onretry?: () => void;
  }

  const { message, framed = true, divided = false, onretry }: Props = $props();
</script>

<div
  class={cn(
    "flex items-center gap-3 px-4 py-3 @sm:px-5",
    framed && "rounded-xl border border-muted-foreground/20",
    divided && "border-t border-border/70",
  )}
  role="alert"
>
  <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
  <p class="min-w-0 flex-1 text-pretty text-[13px] text-muted-foreground">{message}</p>
  {#if onretry}
    <Button variant="outline" size="sm" class="h-8 shrink-0 text-[13px]" onclick={onretry}>
      {m.common_actions_try_again()}
    </Button>
  {/if}
</div>
