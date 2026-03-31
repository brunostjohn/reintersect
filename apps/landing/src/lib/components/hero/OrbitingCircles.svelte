<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";

  interface Props {
    class?: string;
    reverse?: boolean;
    duration?: number;
    delay?: number;
    radius?: number;
    path?: boolean;
    children?: Snippet;
  }

  const {
    class: className = "",
    reverse = false,
    duration = 20,
    delay = 0,
    radius = 50,
    path = true,
    children,
  }: Props = $props();
</script>

{#if path}
  <svg
    xmlns="http://www.w3.org/2000/svg"
    version="1.1"
    class="pointer-events-none absolute inset-0 h-full w-full"
  >
    <title>Orbiting Circles</title>
    <circle
      class="stroke-black/10 stroke-1 dark:stroke-white/10"
      cx="50%"
      cy="50%"
      r={radius}
      fill="none"
      stroke-dasharray="4 4"
    />
  </svg>
  <div
    style:--delay={delay}
    style:--duration={duration}
    style:--radius={radius}
    class={cn(
      "absolute flex h-full w-full transform-gpu animate-orbit items-center justify-center rounded-full border bg-black/10 [animation-delay:calc(var(--delay)*1000ms)] dark:bg-white/10",
      { "[animation-direction:reverse]": reverse },
      className
    )}
  >
    {@render children?.()}
  </div>
{/if}
