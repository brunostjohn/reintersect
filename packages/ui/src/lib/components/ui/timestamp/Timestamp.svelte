<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { useTimestamp } from "#lib/hooks/index.js";
  import { cn } from "#lib/utils.js";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date | string | number;
    size?: "sm" | "xs";
  }

  const { time, size = "sm", class: className, ...rest }: Props = $props();

  const dateTime = $derived(time instanceof Date ? time : new Date(time));
  const timestamp = useTimestamp(() => ({ time: dateTime }));

  let tooltipOpen = $state(false);

  const fullTimestamp = $derived(
    tooltipOpen
      ? dateTime.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })
      : "",
  );
</script>

<Tooltip.Root delayDuration={500} bind:open={tooltipOpen}>
  <Tooltip.Trigger>
    {#snippet child({ props: triggerProps })}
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
  </Tooltip.Trigger>
  <Tooltip.Content> {fullTimestamp} </Tooltip.Content>
</Tooltip.Root>
