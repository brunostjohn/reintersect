<script lang="ts">
  import { useTimestamp } from "$lib/hooks";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui";

  interface Props extends HTMLAttributes<HTMLParagraphElement> {
    time: Date;
    element?: HTMLParagraphElement;
  }

  const { time, class: className, element = $bindable(undefined), ...rest }: Props = $props();

  let timestamp = useTimestamp(() => ({ time }));
</script>

<p
  bind:this={timestamp.element}
  class={cn("text-muted-foreground text-xs leading-none", className)}
  {...rest}
>
  {timestamp.time}
</p>
