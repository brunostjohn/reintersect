<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { formatNumeral } from "#model/format.ts";
  import { countUp } from "./numeral";

  interface Props {
    value: number;
    label: string;
    elapsedMs: number;
    reducedMotion: boolean;
    size?: "hero" | "stat";
    swatch?: string;
  }

  const { value, label, elapsedMs, reducedMotion, size = "hero", swatch }: Props = $props();

  const counted = $derived(countUp({ value, elapsedMs, reducedMotion }));
</script>

<div class="min-w-0">
  <p
    class={cn(
      "font-bold leading-[0.92] tracking-[-0.04em] tabular-nums",
      size === "hero" ? "text-[clamp(52px,5.8cqw,88px)]" : "text-[clamp(40px,4.2cqw,62px)]",
    )}
  >
    <span aria-hidden="true">{formatNumeral(counted)}</span>
    <span class="sr-only">{formatNumeral(value)}</span>
  </p>
  <p
    class={cn(
      "flex items-center gap-2 text-[15px] leading-[1.35] text-[color:var(--passport-secondary)]",
      size === "hero" ? "mt-2" : "mt-1",
    )}
  >
    {#if swatch !== undefined}
      <span
        aria-hidden="true"
        class="size-2 shrink-0 rounded-[2px]"
        style:background-color={swatch}
      ></span>
    {/if}
    {label}
  </p>
</div>
