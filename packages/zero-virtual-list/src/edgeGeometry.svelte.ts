import type { EffectiveViewport } from "./effectiveViewport.svelte";
import type { RowRun, RunEdge } from "./run.svelte";

export interface EdgeGeometryOptions<TRow> {
  run: RowRun<TRow>;
  viewport: EffectiveViewport;
  itemSize: number;
  pageSize: () => number;
  scrollOffset: () => number;
  totalSize: () => number;
  ranged: () => boolean;
}

export class EdgeGeometry<TRow> {
  readonly #options: EdgeGeometryOptions<TRow>;

  constructor(options: EdgeGeometryOptions<TRow>) {
    this.#options = options;
  }

  get topInset() {
    const { run, itemSize } = this.#options;
    return run.length > 0 && !run.provenStart ? itemSize : 0;
  }

  get bottomInset() {
    const { run, itemSize } = this.#options;
    return run.length > 0 && !run.provenEnd ? itemSize : 0;
  }

  get pageEstimatePx() {
    const { itemSize, pageSize } = this.#options;
    return pageSize() * itemSize;
  }

  get pageContentPx() {
    const { run, itemSize, pageSize, totalSize } = this.#options;
    if (run.length === 0) return pageSize() * itemSize;

    const content = totalSize() - this.topInset - this.bottomInset;
    return pageSize() * (content > 0 ? content / run.length : itemSize);
  }

  distanceTo(edge: RunEdge): number | null {
    const { viewport, scrollOffset, totalSize, ranged } = this.#options;
    if (!ranged()) return null;

    const offset = scrollOffset();
    if (edge === "start") return offset - viewport.scrollMargin - this.topInset;

    return viewport.scrollMargin + totalSize() - this.bottomInset - offset - viewport.height;
  }
}
