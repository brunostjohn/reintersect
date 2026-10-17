<script lang="ts">
  import type { RecordEdge } from "./recordDraft";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { nearestRecordWord, recordWordElement } from "./recordWordHit";

  interface Props {
    edge: RecordEdge;
    container: HTMLElement | undefined;
    index: number;
    wordCount: number;
    word: string;
    disabled?: boolean;
    onmove: (index: number) => void;
    onstep: (delta: number) => void;
  }

  const {
    edge,
    container,
    index,
    wordCount,
    word,
    disabled = false,
    onmove,
    onstep,
  }: Props = $props();

  interface HandleBox {
    readonly left: number;
    readonly top: number;
    readonly height: number;
  }

  const HANDLE_GAP_PX = 1;

  const STEPS: Readonly<Record<string, number>> = {
    ArrowLeft: -1,
    ArrowDown: -1,
    ArrowRight: 1,
    ArrowUp: 1,
  };

  let box = $state.raw<HandleBox | null>(null);
  let dragging = $state(false);

  const label = $derived(
    edge === "start" ? m.calls_stage_record_trim_start() : m.calls_stage_record_trim_end(),
  );

  $effect(() => {
    const within = container;
    const at = index;

    if (within === undefined) return;

    const measure = () => {
      const wordBox = recordWordElement(within, at)?.getBoundingClientRect();

      if (wordBox === undefined) {
        box = null;
        return;
      }

      const frame = within.getBoundingClientRect();
      const x = edge === "start" ? wordBox.left - HANDLE_GAP_PX - 2 : wordBox.right + HANDLE_GAP_PX;

      box = { left: x - frame.left, top: wordBox.top - frame.top, height: wordBox.height };
    };
    const observer = new ResizeObserver(measure);

    measure();
    observer.observe(within);

    return () => observer.disconnect();
  });

  const startDrag = (event: PointerEvent & { currentTarget: HTMLSpanElement }) => {
    if (disabled || event.button !== 0) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    dragging = true;
  };

  const drag = (event: PointerEvent) => {
    if (!dragging || container === undefined) return;

    const next = nearestRecordWord(container, { x: event.clientX, y: event.clientY });

    if (next !== null && next !== index) onmove(next);
  };

  const stopDrag = () => {
    dragging = false;
  };

  const onkeydown = (event: KeyboardEvent) => {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;

    const step = STEPS[event.key];

    if (step !== undefined) onstep(step);
    else if (event.key === "Home") onmove(0);
    else if (event.key === "End") onmove(wordCount - 1);
    else return;

    event.preventDefault();
  };
</script>

<span
  role="slider"
  tabindex={disabled ? -1 : 0}
  aria-label={label}
  aria-orientation="horizontal"
  aria-valuemin={1}
  aria-valuemax={wordCount}
  aria-valuenow={index + 1}
  aria-valuetext={m.calls_stage_record_trim_value({ word, position: index + 1, count: wordCount })}
  aria-disabled={disabled}
  data-record-handle={edge}
  class={cn(
    "absolute z-10 w-0.5 touch-none rounded-full bg-foreground outline-none transition-[left,top,opacity] duration-100 ease-out motion-reduce:transition-none",
    "before:absolute before:-inset-x-3 before:-inset-y-2 before:content-['']",
    "after:absolute after:left-1/2 after:size-2 after:-translate-x-1/2 after:rounded-full after:bg-foreground after:content-['']",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    edge === "start" ? "after:-top-1.5" : "after:-bottom-1.5",
    disabled ? "opacity-40" : "cursor-ew-resize",
    dragging && "transition-none",
    box === null && "invisible",
  )}
  style:left="{box?.left ?? 0}px"
  style:top="{box?.top ?? 0}px"
  style:height="{box?.height ?? 0}px"
  onpointerdown={startDrag}
  onpointermove={drag}
  onpointerup={stopDrag}
  onpointercancel={stopDrag}
  onlostpointercapture={stopDrag}
  {onkeydown}
></span>
