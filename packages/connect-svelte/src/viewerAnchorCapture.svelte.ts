import type { RunesVirtualizer } from "@reintersect/virtual-svelte";
import type { ViewerAnchor } from "./types";
import { on } from "svelte/events";

const CAPTURE_DELAY_MS = 150;

export interface AnchorCaptureOptions<TRow> {
  readonly virtualizer: RunesVirtualizer<HTMLElement, HTMLElement>;
  readonly scrollElement: () => HTMLElement | null;
  readonly listElement: () => HTMLElement | null;
  readonly rows: () => ReadonlyArray<TRow>;
  readonly keyOf: (row: TRow) => string;
  readonly landingActive: () => boolean;
  readonly onAnchor: () => ((anchor: ViewerAnchor) => void) | undefined;
}

export const captureViewerAnchor = <TRow>(options: AnchorCaptureOptions<TRow>) => {
  const capture = () => {
    const scroller = options.scrollElement();
    const onAnchor = options.onAnchor();
    if (onAnchor === undefined || scroller === null || options.landingActive()) return;

    const offset = scroller.scrollTop;
    const item = options.virtualizer.items.find((candidate) => candidate.end > offset);
    const anchorRow = item === undefined ? undefined : options.rows()[item.index];
    if (item === undefined || anchorRow === undefined) return;

    onAnchor({ id: options.keyOf(anchorRow), offset: offset - item.start });
  };

  $effect(() => {
    const scroller = options.scrollElement();
    const list = options.listElement();
    if (scroller === null || list === null || options.onAnchor() === undefined) return;

    const pending: { timer?: ReturnType<typeof setTimeout> } = {};
    const schedule = () => {
      clearTimeout(pending.timer);
      pending.timer = setTimeout(capture, CAPTURE_DELAY_MS);
    };
    const releases = [
      on(scroller, "scroll", schedule, { passive: true }),
      on(list, "pointerdown", capture),
      on(list, "keydown", capture),
      on(window, "pagehide", capture),
    ];

    return () => {
      clearTimeout(pending.timer);
      for (const release of releases) release();
    };
  });
};
