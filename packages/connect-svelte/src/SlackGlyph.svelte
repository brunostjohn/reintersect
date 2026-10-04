<script module lang="ts">
  const SLACK_MARKS = [
    {
      key: "red",
      brandFill: "#E01E5A",
      d: "M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z",
    },
    {
      key: "blue",
      brandFill: "#36C5F0",
      d: "M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z",
    },
    {
      key: "green",
      brandFill: "#2EB67D",
      d: "M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.268 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312z",
    },
    {
      key: "yellow",
      brandFill: "#ECB22E",
      d: "M15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.268a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z",
    },
  ] as const;
</script>

<script lang="ts">
  import type Slack from "@lucide/svelte/icons/slack";
  import type { ComponentProps } from "svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends ComponentProps<typeof Slack> {
    brand?: boolean;
  }

  const {
    size = 24,
    color = "currentColor",
    brand = false,
    class: className,
    strokeWidth: _strokeWidth,
    absoluteStrokeWidth: _absoluteStrokeWidth,
    iconNode: _iconNode,
    ...rest
  }: Props = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="-2 -2 28 28"
  stroke="none"
  class={cn("lucide lucide-slack", className)}
  aria-hidden="true"
  {...rest}
>
  {#each SLACK_MARKS as mark (mark.key)}
    <path d={mark.d} fill={brand ? mark.brandFill : color} />
  {/each}
</svg>
