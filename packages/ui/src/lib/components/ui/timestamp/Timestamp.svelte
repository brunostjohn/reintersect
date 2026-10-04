<script module lang="ts">
  const timeOfDayFormatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
</script>

<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import type { TimestampFormat } from "#lib/hooks/timestampFormat.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { useTimestamp } from "#lib/hooks/useTimestamp.svelte.js";
  import { cn } from "#lib/utils.js";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date | string | number;
    size?: "sm" | "xs";
    live?: boolean;
    format?: TimestampFormat;
    includeTime?: boolean;
    tooltipPrefix?: string;
    variant?: "relative" | "timeOfDay";
  }

  const {
    time,
    size = "sm",
    live = true,
    format,
    includeTime = false,
    tooltipPrefix,
    variant = "relative",
    class: className,
    ...rest
  }: Props = $props();

  const dateTime = $derived(time instanceof Date ? time : new Date(time));
  const timestamp = useTimestamp(() => ({
    time: dateTime,
    live: live && variant === "relative",
    format,
    includeTime,
  }));
  const displayTime = $derived(
    variant === "timeOfDay" ? timeOfDayFormatter.format(dateTime) : timestamp.time,
  );

  let tooltipOpen = $state(false);

  const fullTimestamp = $derived.by(() => {
    if (!tooltipOpen) return "";

    const absolute = dateTime.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
    return tooltipPrefix === undefined ? absolute : `${tooltipPrefix} ${absolute}`;
  });
</script>

{#snippet label(triggerProps: Record<string, unknown>)}
  <p
    class={cn(
      "leading-none text-muted-foreground",
      size === "xs" ? "text-[0.65rem] sm:text-xs" : "text-xs sm:text-sm",
      className,
    )}
    {...rest}
    {...triggerProps}
  >
    <time datetime={dateTime.toISOString()}> {displayTime} </time>
  </p>
{/snippet}

{#if live}
  <Tooltip.Root delayDuration={500} bind:open={tooltipOpen}>
    <Tooltip.Trigger>
      {#snippet child({ props: triggerProps })}
        {@render label(triggerProps)}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content> {fullTimestamp} </Tooltip.Content>
  </Tooltip.Root>
{:else}
  {@render label({})}
{/if}
