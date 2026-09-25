<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, MessageKit, useActionFeedback } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { Duration } from "effect";
  import { Check, Copy, LoaderCircle, X } from "lucide";
  import { MorphIcon } from "morphicons/svelte";

  interface Props {
    text: () => string;
    label?: string;
    tooltipEnabled?: boolean;
  }

  const { text, label = m.common_actions_copy(), tooltipEnabled = true }: Props = $props();

  const feedback = useActionFeedback(() => ({
    completedDuration: Duration.millis(1200),
    runningDelay: Duration.millis(50),
    runningMinDuration: Duration.millis(250),
    showFailedState: true,
    tooltips: {
      running: m.agents_activity_message_copying(),
      completed: m.common_status_copied_exclaim(),
      idle: label,
      failed: m.common_feedback_copy_failed_try_again(),
    },
  }));

  const icon = $derived.by(() => {
    switch (feedback.status) {
      case "running":
        return LoaderCircle;
      case "completed":
        return Check;
      case "failed":
        return X;
      default:
        return Copy;
    }
  });

  const copy = async () => {
    const value = text();

    if (!value) throw new Error("Nothing to copy");

    try {
      await copyTextToClipboard(value);
    } catch (error) {
      captureException(error);
      throw error;
    }
  };

  const handleCopy = async () => {
    await feedback.run(copy).catch(() => undefined);
  };
</script>

<MessageKit.Action delayDuration={700} {tooltipEnabled}>
  {#snippet tooltip()}
    <p>{feedback.tooltip}</p>
  {/snippet}
  <Button
    variant="ghost"
    size="icon"
    class="h-8 w-8"
    aria-label={label}
    disabled={feedback.running}
    onclick={handleCopy}
  >
    <MorphIcon
      {icon}
      spring="snappy"
      class={cn(
        "h-4 w-4 transition-colors",
        feedback.status === "running" && "animate-spin",
        feedback.status === "completed" && "text-green-600 dark:text-green-400",
        feedback.status === "failed" && "text-destructive",
      )}
    />
    <span class="sr-only" aria-live="polite">
      {feedback.status === "completed" ? m.common_status_copied() : ""}
    </span>
  </Button>
</MessageKit.Action>
