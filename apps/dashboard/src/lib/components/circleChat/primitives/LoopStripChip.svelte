<script lang="ts">
  import type { LoopStripKind } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { cn } from "@reintersect/ui/utils";
  import { LOOP_STRIP_PHASES } from "./phases";

  interface Props {
    kind: LoopStripKind;
    count: number;
    pressed?: boolean;
    class?: string;
    onclick?: (event: MouseEvent) => void;
  }

  const { kind, count, pressed = false, class: className, onclick }: Props = $props();
</script>

<button
  type="button"
  class={cn(
    "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    pressed
      ? "bg-muted text-foreground"
      : "text-foreground/80 hover:bg-muted/50 hover:text-foreground",
    className,
  )}
  aria-pressed={pressed}
  data-loop-chip={kind}
  {onclick}
>
  <PhaseGlyph phase={LOOP_STRIP_PHASES[kind]} class="size-3.5" />
  {m.circle_chat_loop_chip({ kind, count })}
</button>
