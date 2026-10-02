<script lang="ts">
  import {
    boundaryDigit,
    changedColumns,
    nextOffset,
    REEL_CELLS,
    REEL_SPINS,
    reelColumns,
    settledOffset,
    translatedCells,
  } from "./reelNumber";

  interface Props {
    value: number;
    label?: string;
  }

  const { value, label }: Props = $props();

  const columns = $derived(reelColumns(value));

  let root = $state<HTMLElement>();

  interface ColumnState {
    offset: number;
    spinning: boolean;
  }

  const states = new Map<number, ColumnState>();
  const rendered: { digits: ReadonlyArray<number> } = { digits: [] };

  interface OffsetWrite {
    strip: HTMLElement;
    offset: number;
    jump: boolean;
  }

  const writeOffset = ({ strip, offset, jump }: OffsetWrite) => {
    strip.style.setProperty("--reel-run-dur", jump ? "0ms" : "var(--reel-dur)");
    strip.style.willChange = jump ? "" : "transform";
    if (jump) strip.style.setProperty("--reel-run-delay", "0ms");
    strip.style.transform = `translateY(calc(var(--reel-cell) * ${-offset}))`;
  };

  const writeStagger = (strip: HTMLElement, index: number) => {
    strip.style.setProperty("--reel-run-delay", `calc(${index} * var(--reel-stagger))`);
  };

  const fadeIn = (strip: HTMLElement) => {
    strip.style.opacity = "0";
    void strip.offsetHeight;
    strip.style.setProperty("--reel-run-dur", "var(--reel-arrive-dur)");
    strip.style.opacity = "1";
  };

  const stripFor = (place: number) =>
    root?.querySelector<HTMLElement>(`[data-reel-place="${place}"]`) ?? undefined;

  const currentOffsetOf = (strip: HTMLElement, state: ColumnState | undefined) => {
    if (state === undefined) return 0;
    if (!state.spinning) return state.offset;

    const cellPx = strip.firstElementChild?.getBoundingClientRect().height ?? 0;
    const measured = translatedCells({ transform: getComputedStyle(strip).transform, cellPx });

    return settledOffset(measured ?? state.offset);
  };

  const settle = (event: TransitionEvent & { currentTarget: HTMLElement }, place: number) => {
    const state = states.get(place);

    if (event.propertyName !== "transform" || state === undefined) return;

    const offset = settledOffset(state.offset);

    writeOffset({ strip: event.currentTarget, offset, jump: true });
    void event.currentTarget.offsetHeight;
    states.set(place, { offset, spinning: false });
  };

  $effect(() => {
    const placed = columns;
    const digits = placed.map(({ digit }) => digit);
    const changed = changedColumns(rendered.digits, digits);

    for (const [order, index] of changed.entries()) {
      const column = placed[index];
      const strip = column === undefined ? undefined : stripFor(column.place);

      if (column === undefined || strip === undefined) continue;

      const state = states.get(column.place);

      if (state === undefined) {
        writeOffset({ strip, offset: column.digit, jump: true });
        if (rendered.digits.length > 0) fadeIn(strip);
        states.set(column.place, { offset: column.digit, spinning: false });
        continue;
      }

      const current = currentOffsetOf(strip, state);
      const offset = nextOffset({
        current,
        prev: boundaryDigit(current),
        next: column.digit,
        spins: REEL_SPINS,
      });

      writeOffset({ strip, offset: current, jump: true });
      void strip.offsetHeight;
      writeStagger(strip, order);
      writeOffset({ strip, offset, jump: false });
      states.set(column.place, { offset, spinning: true });
    }

    rendered.digits = digits;

    for (const place of states.keys()) {
      if (place >= placed.length) states.delete(place);
    }
  });
</script>

<span bind:this={root} class="t-reel" role="img" aria-label={label ?? String(value)}>
  {#each columns as column (column.place)}
    <span class="t-reel-col" aria-hidden="true">
      <span
        class="t-reel-strip"
        data-reel-place={column.place}
        ontransitionend={(event) => settle(event, column.place)}
      >
        {#each REEL_CELLS as cell, index (index)}
          <span class="t-reel-digit">{cell}</span>
        {/each}
      </span>
    </span>
  {/each}
</span>

<style>
  .t-reel {
    --reel-dur: 700ms;
    --reel-cell: 1.25rem;
    --reel-stagger: 60ms;
    --reel-arrive-dur: 180ms;
    --reel-ease: cubic-bezier(0.16, 1, 0.3, 1);
    display: inline-flex;
    align-items: baseline;
    font-variant-numeric: tabular-nums;
  }

  .t-reel-col {
    height: var(--reel-cell);
    overflow: hidden;
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent 0%,
      #000 22%,
      #000 78%,
      transparent 100%
    );
    mask-image: linear-gradient(to bottom, transparent 0%, #000 22%, #000 78%, transparent 100%);
  }

  .t-reel-strip {
    display: block;
    transition:
      transform var(--reel-run-dur, 0ms) var(--reel-ease) var(--reel-run-delay, 0ms),
      opacity var(--reel-run-dur, 0ms) linear;
  }

  .t-reel-digit {
    display: block;
    height: var(--reel-cell);
    line-height: var(--reel-cell);
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .t-reel-strip {
      transition: none;
    }
  }
</style>
