import type { TimelineZoomBy } from "./types";

export const WHEEL_ZOOM_RATE = 0.01;

export const WHEEL_ZOOM_MAX_RATIO = 1.5;

export const ZOOM_SETTLE_MS = 400;

interface GestureScale {
  readonly scale: number;
  readonly clientX: number;
}

const isGestureEvent = (event: Event): event is Event & GestureScale =>
  "scale" in event && "clientX" in event;

export const wheelZoomRatio = (deltaPx: number) =>
  Math.min(
    WHEEL_ZOOM_MAX_RATIO,
    Math.max(1 / WHEEL_ZOOM_MAX_RATIO, Math.exp(deltaPx * WHEEL_ZOOM_RATE)),
  );

export class TimelineZoomFrame {
  readonly #apply: (zoom: TimelineZoomBy) => void;
  #pending: TimelineZoomBy | null = null;
  #frame: number | undefined;

  constructor(apply: (zoom: TimelineZoomBy) => void) {
    this.#apply = apply;
  }

  push = ({ ratio, clientX }: TimelineZoomBy) => {
    this.#pending = { ratio: ratio * (this.#pending?.ratio ?? 1), clientX };
    this.#frame ??= requestAnimationFrame(this.#flush);
  };

  stop = () => {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);

    this.#frame = undefined;
    this.#pending = null;
  };

  #flush = () => {
    const pending = this.#pending;

    this.#frame = undefined;
    this.#pending = null;
    if (pending !== null) this.#apply(pending);
  };
}

export class SafariPinch {
  readonly #zoom: (zoom: TimelineZoomBy) => void;
  #scale: number | null = null;

  constructor(zoom: (zoom: TimelineZoomBy) => void) {
    this.#zoom = zoom;
  }

  get active() {
    return this.#scale !== null;
  }

  readonly start = (event: Event) => {
    event.preventDefault();
    this.#scale = 1;
  };

  readonly change = (event: Event) => {
    event.preventDefault();

    const previous = this.#scale;

    if (previous === null || !isGestureEvent(event) || event.scale <= 0) return;

    this.#scale = event.scale;
    this.#zoom({ ratio: previous / event.scale, clientX: event.clientX });
  };

  readonly end = (event: Event) => {
    event.preventDefault();
    this.#scale = null;
  };
}

export class ZoomGestureSettle {
  readonly #settled: (span: number) => void;
  #span: number | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(settled: (span: number) => void) {
    this.#settled = settled;
  }

  note = (span: number) => {
    clearTimeout(this.#timer);
    this.#span = span;
    this.#timer = setTimeout(this.flush, ZOOM_SETTLE_MS);
  };

  flush = () => {
    const span = this.#span;

    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#span = undefined;
    if (span !== undefined) this.#settled(span);
  };
}
