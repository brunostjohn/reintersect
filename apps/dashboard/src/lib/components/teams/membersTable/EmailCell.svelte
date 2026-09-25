<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, Tooltip, useActionFeedback } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";

  interface Props {
    alwaysShowIcon?: boolean;
    class?: string;
    email: string;
  }

  const { alwaysShowIcon = false, class: className, email }: Props = $props();

  const copyFeedback = useActionFeedback(() => ({
    showFailedState: true,
    tooltips: {
      running: m.common_status_copying(),
      completed: m.common_status_copied_exclaim(),
      idle: m.circles_members_email_copy(),
      failed: m.common_feedback_copy_failed_try_again(),
    },
  }));

  const copyEmail = async () => {
    try {
      await copyTextToClipboard(email);
    } catch (error) {
      captureException(error);
      throw error;
    }
  };

  const handleCopy = async (event: MouseEvent) => {
    event.stopPropagation();

    try {
      await copyFeedback.run(copyEmail);
    } catch {
      // Feedback owns the visible failure state.
    }
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props: _triggerProps })}
      <Button
        {..._triggerProps}
        variant="ghost"
        class={cn(
          "group/email h-auto w-full min-w-0 justify-start gap-1 rounded-sm bg-transparent p-0 text-left font-normal hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          className,
        )}
        aria-label={m.circles_members_email_copy_label({ email })}
        disabled={copyFeedback.running}
        onclick={handleCopy}
      >
        <span class="min-w-0 truncate">{email}</span>
        <span
          class={cn(
            "inline-flex size-4 shrink-0 items-center justify-center opacity-0 transition-opacity group-hover/email:opacity-100 group-focus-visible/email:opacity-100",
            alwaysShowIcon && "opacity-100",
            copyFeedback.status !== "idle" && "opacity-100",
          )}
          aria-hidden="true"
        >
          {#if copyFeedback.status === "running"}
            <Loader2 class="size-3.5 animate-spin" />
          {:else if copyFeedback.status === "completed"}
            <Check class="size-3.5 text-green-600 dark:text-green-400" />
          {:else if copyFeedback.status === "failed"}
            <X class="size-3.5 text-destructive" />
          {:else}
            <Copy class="size-3.5" />
          {/if}
        </span>
        <span class="sr-only" aria-live="polite">
          {copyFeedback.status === "completed" ? m.common_status_copied() : ""}
        </span>
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="bottom">{copyFeedback.tooltip}</Tooltip.Content>
</Tooltip.Root>
