<script lang="ts">
  import { cn } from "#lib/utils.js";
  import { rollingDigits } from "./rollingDigits.ts";

  interface Props {
    value: number;
    animate?: boolean;
    class?: string;
  }

  const { value, animate = true, class: className }: Props = $props();

  const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  const digits = $derived(rollingDigits(value));
  const negative = $derived(Math.trunc(value) < 0);
</script>

<span class={cn("rolling-number", className)} data-animate={animate}>
  <span class="sr-only">{Math.trunc(value)}</span>
  {#if negative}
    <span aria-hidden="true">-</span>
  {/if}
  {#each digits as { place, digit } (place)}
    <span aria-hidden="true" class="rolling-number-column">
      <span class="rolling-number-strip" style:--rolling-number-digit={digit}>
        {#each CELLS as cell (cell)}
          <span class="rolling-number-cell">{cell}</span>
        {/each}
      </span>
    </span>
  {/each}
</span>

<style>
  .rolling-number {
    --rolling-number-duration: 400ms;
    --rolling-number-ease: cubic-bezier(0.16, 1, 0.3, 1);
    display: inline-flex;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    vertical-align: top;
  }

  .rolling-number-column {
    display: inline-block;
    height: 1lh;
    overflow: hidden;
    contain: paint;
  }

  .rolling-number-strip {
    display: flex;
    flex-direction: column;
    transform: translateY(calc(var(--rolling-number-digit) * -10%));
    transition: transform var(--rolling-number-duration) var(--rolling-number-ease);
  }

  .rolling-number-cell {
    display: block;
    height: 1lh;
    text-align: center;
  }

  .rolling-number[data-animate="false"] .rolling-number-strip {
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .rolling-number-strip {
      transition: none;
    }
  }
</style>
