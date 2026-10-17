<script lang="ts">
  import type { ButtonProps } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import { Button, useActionFeedback } from "@reintersect/ui";
  import CopyFeedbackIcon from "./CopyFeedbackIcon.svelte";
  import { copyFeedbackOptions } from "./copyFeedbackOptions";

  interface Props {
    label: string;
    errorToast: string;
    copy: () => Promise<unknown> | unknown;
    variant?: ButtonProps["variant"];
    size?: ButtonProps["size"];
    disabled?: boolean;
    class?: string;
    iconClass?: string;
    iconTone?: "status" | "inherit";
    children: Snippet;
  }

  const {
    label,
    errorToast,
    copy,
    variant,
    size,
    disabled,
    class: className,
    iconClass,
    iconTone,
    children,
  }: Props = $props();

  const feedback = useActionFeedback(() => copyFeedbackOptions({ label, errorToast }));
</script>

<Button
  {variant}
  {size}
  {disabled}
  class={className}
  aria-label={label}
  aria-busy={feedback.running || undefined}
  onclick={() => void feedback.run(copy).catch(() => undefined)}
>
  <CopyFeedbackIcon status={feedback.status} tone={iconTone} class={iconClass} />
  {@render children()}
</Button>
