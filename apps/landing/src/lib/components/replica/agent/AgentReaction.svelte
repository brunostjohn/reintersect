<script module lang="ts">
  const EMOJI_TINTS: Record<string, string> = {
    "🥳": "rgb(250 204 21)",
  };
  const FALLBACK_TINT = "hsl(var(--foreground))";
</script>

<script lang="ts">
  import { revealStyle } from "$lib/components/replica/machine/motion";

  interface Props {
    emoji: string;
    count: number;
    progress: number;
  }

  const { emoji, count, progress }: Props = $props();
</script>

<span
  class="relative m-[3px] flex min-h-7 select-none items-center justify-center rounded-full"
  style={revealStyle({ progress, rise: 6, scale: 0.8 })}
>
  <span
    class="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] bg-gradient-to-b from-foreground/[0.09] to-foreground/[0.035] shadow-[0_0_0_0px_hsl(0_0%_100%/0.06),0_1px_2px_hsl(0_0%_0%/0.28)] backdrop-blur-[8px] backdrop-saturate-[1.2]"
  >
    <span
      class="absolute inset-0 opacity-[0.175]"
      style:background={EMOJI_TINTS[emoji] ?? FALLBACK_TINT}
    ></span>
  </span>
  <span class="relative flex items-center gap-1.5 px-2.5 py-1.5">
    <span class="text-sm leading-none">{emoji}</span>
    <span class="text-xs font-medium leading-none tabular-nums text-foreground">{count}</span>
  </span>
</span>
