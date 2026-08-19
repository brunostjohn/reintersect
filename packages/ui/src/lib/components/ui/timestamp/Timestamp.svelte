<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { type TimestampFormat, useTimestamp } from "#lib/hooks/index.js";
  import { cn } from "#lib/utils.js";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date | string | number;
    size?: "sm" | "xs";
    live?: boolean;
    format?: TimestampFormat;
    includeTime?: boolean;
    tooltipPrefix?: string;
  }

  const {
    time,
    size = "sm",
    live = true,
    format,
    includeTime = false,
    tooltipPrefix,
    class: className,
    ...rest
  }: Props = $props();

  const dateTime = $derived(time instanceof Date ? time : new Date(time));
  const timestamp = useTimestamp(() => ({ time: dateTime, live, format, includeTime }));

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
    <time datetime={dateTime.toISOString()}> {timestamp.time} </time>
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
