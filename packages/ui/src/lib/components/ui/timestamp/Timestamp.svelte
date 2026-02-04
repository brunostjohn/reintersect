<script lang="ts">
  import { useTimestamp } from "$lib/hooks";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date | string | number;
    size?: "sm" | "xs";
  }

  const { time, size = "sm", class: className, ...rest }: Props = $props();

  const dateTime = $derived(time instanceof Date ? time : new Date(time));
  const timestamp = useTimestamp(() => ({ time: dateTime }));
</script>

<p
  class={cn("leading-none text-muted-foreground", size === "xs" ? "text-xs" : "text-sm", className)}
  {...rest}
>
  <time datetime={dateTime.toISOString()}>
    {timestamp.time}
  </time>
</p>
