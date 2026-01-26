<script lang="ts">
  import { useTimestamp } from "$lib/hooks";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date;
    size?: "sm" | "xs";
  }

  let { time, size = "sm", class: className, ...rest }: Props = $props();

  const timestamp = useTimestamp(() => ({ time }));
</script>

<p
  class={cn("text-muted-foreground leading-none", size === "xs" ? "text-xs" : "text-sm", className)}
  {...rest}
>
  <time datetime={time.toISOString()}>
    {timestamp.time}
  </time>
</p>
