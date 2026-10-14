<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import type { TimestampFormat } from "#lib/hooks/timestampFormat.js";
  import { formatTimestamp } from "#lib/hooks/timestampFormat.js";
  import { cn } from "#lib/utils.js";
  import LiveTimestamp from "./LiveTimestamp.svelte";
  import { timeOfDay } from "./timeOfDay";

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
  const labelClass = $derived(
    cn(
      "leading-none text-muted-foreground",
      size === "xs" ? "text-[0.65rem] sm:text-xs" : "text-xs sm:text-sm",
      className,
    ),
  );
  const staticTime = $derived.by(() => {
    if (live) return "";
    if (variant === "timeOfDay") return timeOfDay(dateTime);

    return formatTimestamp({
      currentTime: new Date(),
      format: format ?? "relative",
      includeTime,
      time: dateTime,
    }).time;
  });
</script>

{#if live}
  <LiveTimestamp
    {dateTime}
    {format}
    {includeTime}
    {tooltipPrefix}
    {variant}
    class={labelClass}
    {...rest}
  />
{:else}
  <p class={labelClass} {...rest}>
    <time datetime={dateTime.toISOString()}> {staticTime} </time>
  </p>
{/if}
