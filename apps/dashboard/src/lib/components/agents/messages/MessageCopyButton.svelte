<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, MessageKit, useActionFeedback } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { Predicate } from "effect";
  import { writePendingTextToClipboard } from "$lib/clipboard";
  import CopyFeedbackIcon from "$lib/components/copyFeedback/CopyFeedbackIcon.svelte";
  import { copyFeedbackOptions } from "$lib/components/copyFeedback/copyFeedbackOptions";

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

  const feedback = useActionFeedback(() => copyFeedbackOptions({ label }));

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
    <CopyFeedbackIcon status={feedback.status} />
  </Button>
</MessageKit.Action>
