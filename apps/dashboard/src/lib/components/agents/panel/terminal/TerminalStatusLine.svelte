<script lang="ts">
  import type { TerminalViewAction } from "./types.ts";
  import { Button } from "@reintersect/ui";

  interface Props {
    message: string;
    action?: TerminalViewAction;
    onAction: (action: TerminalViewAction) => void;
  }

  const { message, action, onAction }: Props = $props();
</script>

<div
  class="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-border/70 bg-background px-3 text-[13px] text-muted-foreground"
>
  <p aria-live="polite" class="min-w-0 truncate" role="status">
    {message}
  </p>

  {#if action}
    <Button
      class="h-6 shrink-0 px-2 text-[13px] text-foreground"
      onclick={() => onAction(action)}
      size="sm"
      variant="ghost"
    >
      {action.label}
    </Button>
  {/if}
</div>
