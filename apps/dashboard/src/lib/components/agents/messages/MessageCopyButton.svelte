<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, MessageKit, useActionFeedback } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { Duration, Predicate } from "effect";
  import { Check, Copy, LoaderCircle, X } from "lucide";
  import { MorphIcon } from "morphicons/svelte";
  import { writePendingTextToClipboard } from "$lib/clipboard";

  interface Props {
    text: () => string | Promise<string>;
    label?: string;
    tooltipEnabled?: boolean;
    class?: string;
  }

  const {
    text,
    label = m.common_actions_copy(),
    tooltipEnabled = true,
    class: className,
  }: Props = $props();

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

  const requireText = (value: string) => {
    if (!value) throw new Error("Nothing to copy");

    return value;
  };

  const copyPending = async (pending: Promise<string>) => {
    try {
      await writePendingTextToClipboard(pending.then(requireText));
    } catch (error) {
      if (await pending.then(Boolean, () => false)) captureException(error);
      throw error;
    }
  };

  const copyNow = async (value: string) => {
    requireText(value);

    try {
      await copyTextToClipboard(value);
    } catch (error) {
      captureException(error);
      throw error;
    }
  };

  const copy = () => {
    const value = text();

    return Predicate.isPromise(value) ? copyPending(value) : copyNow(value);
  };

  const announcement = $derived.by(() => {
    if (feedback.status === "completed") return m.common_status_copied();
    if (feedback.status === "failed") return m.common_feedback_copy_failed_try_again();

    return "";
  });

  const handleCopy = async () => {
    if (feedback.running) return;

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
    class={cn("h-8 w-8", className)}
    aria-label={label}
    aria-busy={feedback.running || undefined}
    onclick={handleCopy}
  >
    <MorphIcon
      {icon}
      spring="snappy"
      reducedMotion="user"
      class={cn(
        "h-4 w-4 transition-colors",
        feedback.status === "running" && "animate-spin",
        feedback.status === "completed" && "text-green-600 dark:text-green-400",
        feedback.status === "failed" && "text-destructive",
      )}
    />
    <span class="sr-only" aria-live="polite">{announcement}</span>
  </Button>
</MessageKit.Action>
