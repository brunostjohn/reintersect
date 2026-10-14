<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import type { TimestampFormat } from "#lib/hooks/timestampFormat.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { useTimestamp } from "#lib/hooks/useTimestamp.svelte.js";
  import { timeOfDay } from "./timeOfDay";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    dateTime: Date;
    format?: TimestampFormat;
    includeTime: boolean;
    tooltipPrefix?: string;
    variant: "relative" | "timeOfDay";
  }

  const {
    dateTime,
    format,
    includeTime,
    tooltipPrefix,
    variant,
    class: className,
    ...rest
  }: Props = $props();

  const timestamp = useTimestamp(() => ({
    time: dateTime,
    live: variant === "relative",
    format,
    includeTime,
  }));
  const displayTime = $derived(variant === "timeOfDay" ? timeOfDay(dateTime) : timestamp.time);

  let tooltipOpen = $state(false);

  const fullTimestamp = $derived.by(() => {
    if (!tooltipOpen) return "";

    const absolute = dateTime.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
    return tooltipPrefix === undefined ? absolute : `${tooltipPrefix} ${absolute}`;
  });
</script>

<Tooltip.Root delayDuration={500} bind:open={tooltipOpen}>
  <Tooltip.Trigger>
    {#snippet child({ props: triggerProps })}
      <p class={className} {...rest} {...triggerProps}>
        <time datetime={dateTime.toISOString()}> {displayTime} </time>
      </p>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content> {fullTimestamp} </Tooltip.Content>
</Tooltip.Root>
