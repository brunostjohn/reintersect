<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActionFeedbackStore } from "#lib/hooks/useActionFeedback.svelte.js";
  import Check from "@lucide/svelte/icons/check";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import X from "@lucide/svelte/icons/x";
  import { Button, type ButtonProps } from "#lib/components/ui/button/index.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { cn } from "#lib/utils.js";

  interface Props extends ButtonProps {
    /** Feedback controller returned by `useActionFeedback`. Owns tooltip and transient icon state. */
    feedback: ActionFeedbackStore;
    /** Work to run on click. Sync work usually shows only completed/failed feedback, not pending. */
    run: () => Promise<unknown> | unknown;
    children?: Snippet;
  }

  const { feedback, run, children, class: className, ...props }: Props = $props();

  const handleAction = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      await feedback.run(run);
    } catch {
      // Click handlers surface failures through feedback UI/toasts, not event-loop rejections.
    }
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props: triggerProps })}
      <Button
        {...props}
        {...triggerProps}
        variant="ghost"
        class={cn(
          "flex h-7 w-7 flex-row rounded-none p-0 text-muted-foreground hover:text-foreground",
          "bg-transparent hover:bg-transparent",
          className
        )}
        onclick={handleAction}
        disabled={feedback.running || props.disabled}
      >
        {#if feedback.status === "running"}
          <Loader2 class="size-4 animate-spin" />
        {:else if feedback.status === "completed"}
          <Check class="size-4 text-green-500" />
        {:else if feedback.status === "failed"}
          <X class="size-4 text-red-500" />
        {:else}
          {@render children?.()}
        {/if}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="bottom">{feedback.tooltip}</Tooltip.Content>
</Tooltip.Root>
