<script lang="ts">
  import type { TerminalEmptyView, TerminalViewAction } from "./types.ts";
  import { Button, cn, syncShimmerPhase } from "@reintersect/ui";

  interface Props {
    view: TerminalEmptyView;
    pending?: boolean;
    onAction?: (action: TerminalViewAction) => void;
  }

  const { view, pending = false, onAction }: Props = $props();
</script>

<div class="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-sm">
  <p
    {@attach view.working ? syncShimmerPhase : undefined}
    aria-live="polite"
    class={cn("font-medium", view.working ? "shimmer text-muted-foreground" : "text-foreground")}
    role="status"
  >
    {view.title}
  </p>

  {#if view.body}
    <p class="max-w-xs text-muted-foreground">{view.body}</p>
  {/if}

  {#if view.action}
    {@const action = view.action}
    <Button
      class="mt-2 bg-brand-600 text-white hover:bg-brand-700"
      disabled={pending}
      onclick={() => onAction?.(action)}
      size="sm"
    >
      {action.label}
    </Button>
  {/if}
</div>
