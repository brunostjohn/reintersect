<script lang="ts">
  import { useTimestamp } from "$lib/hooks";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date;
    element?: HTMLParagraphElement;
  }

  let { time, class: className, element = $bindable(undefined), ...rest }: Props = $props();

  const timestamp = useTimestamp(() => ({ time, element }));
</script>

<p
  bind:this={element}
  class={cn("text-xs leading-none text-muted-foreground", className)}
  {...rest}
>
  {timestamp.time}
</p>
