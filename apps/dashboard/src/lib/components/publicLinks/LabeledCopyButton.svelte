<script lang="ts">
  import { Button, cn, Tooltip, useActionFeedback } from "@reintersect/ui";
  import CopyFeedbackIcon from "$lib/components/copyFeedback/CopyFeedbackIcon.svelte";
  import { copyFeedbackOptions } from "$lib/components/copyFeedback/copyFeedbackOptions";

  interface Props {
    label: string;
    tooltip?: string;
    errorToast: string;
    copy: () => Promise<unknown> | unknown;
    class?: string;
    disabled?: boolean;
  }

  const { label, tooltip, errorToast, copy, class: className, disabled, ...rest }: Props = $props();

  const feedback = useActionFeedback(() =>
    copyFeedbackOptions({ label: tooltip ?? label, errorToast }),
  );
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        {...rest}
        {disabled}
        variant="outline"
        class={cn("shrink-0 gap-2", className)}
        aria-label={label}
        aria-busy={feedback.running || undefined}
        onclick={() => void feedback.run(copy).catch(() => undefined)}
      >
        <CopyFeedbackIcon status={feedback.status} />
        {label}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>{feedback.tooltip}</Tooltip.Content>
</Tooltip.Root>
