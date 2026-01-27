<script lang="ts">
  import { useTimestamp } from "$lib/hooks";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date | string | number;
    size?: "sm" | "xs";
  }

  let { time, size = "sm", class: className, ...rest }: Props = $props();

  const dateTime = $derived(time instanceof Date ? time : new Date(time));
  const timestamp = useTimestamp(() => ({ time: dateTime }));
</script>

<p
  class={cn("text-muted-foreground leading-none", size === "xs" ? "text-xs" : "text-sm", className)}
  {...rest}
>
  <time datetime={dateTime.toISOString()}>
    {timestamp.time}
  </time>
</p>
