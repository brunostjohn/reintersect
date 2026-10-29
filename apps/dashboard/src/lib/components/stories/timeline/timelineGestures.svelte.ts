import type { TimelineGestureTarget } from "./types";

const DRAG_THRESHOLD_PX = 4;

interface DragState {
  readonly pointerId: number;
  readonly startX: number;
  readonly lastX: number;
  readonly active: boolean;
}

interface TouchPoint {
  readonly x: number;
  readonly y: number;
}

const onScrollbar = (event: PointerEvent) =>
  event.target instanceof HTMLElement &&
  event.target.scrollHeight > event.target.clientHeight &&
  event.clientX - event.target.getBoundingClientRect().left >= event.target.clientWidth;

export class TimelineGestures {
  readonly #target: TimelineGestureTarget;
  readonly #touches = new Map<number, TouchPoint>();
  #dragging = $state(false);
  #drag: DragState | null = null;
  #pinchDistance: number | null = null;
  #suppressClick = false;

  constructor(target: TimelineGestureTarget) {
    this.#target = target;
  }

  get dragging() {
    return this.#dragging;
  }

  readonly pointerdown = (event: PointerEvent) => {
    this.#suppressClick = false;

    if (event.pointerType === "touch") {
      this.#touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (this.#touches.size >= 2) {
      this.#pinchDistance = this.#touchDistance();
      this.#endDrag();
      return;
    }

    if (event.button !== 0 || !event.isPrimary || onScrollbar(event)) return;

    this.#target.stopPanning();
    this.#drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      active: false,
    };
  };

  readonly pointermove = (event: PointerEvent) => {
    if (this.#touches.has(event.pointerId)) {
      this.#touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (this.#pinchDistance !== null) {
      this.#pinch();
      return;
    }

    const drag = this.#drag;

    if (drag === null || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.abs(event.clientX - drag.startX) < DRAG_THRESHOLD_PX) return;

    if (!drag.active && event.currentTarget instanceof Element) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    this.#dragging = true;
    this.#target.panBy(drag.lastX - event.clientX);
    this.#drag = { ...drag, lastX: event.clientX, active: true };
  };

  readonly pointerup = (event: PointerEvent) => {
    this.#releaseTouch(event.pointerId);

    const drag = this.#drag;

    if (drag === null || drag.pointerId !== event.pointerId) return;

    this.#suppressClick = drag.active;
    this.#endDrag();
  };

  readonly pointercancel = (event: PointerEvent) => {
    this.#releaseTouch(event.pointerId);

    if (this.#drag?.pointerId === event.pointerId) this.#endDrag();
  };

  readonly clickcapture = (event: MouseEvent) => {
    if (!this.#suppressClick) return;

    this.#suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  };

  readonly contextmenucapture = (event: MouseEvent) => {
    if (this.#dragging) event.preventDefault();
  };

  #touchDistance() {
    const [first, second] = [...this.#touches.values()];

    return Math.hypot(first.x - second.x, first.y - second.y);
  }

  #pinch() {
    if (this.#pinchDistance === null || this.#touches.size < 2) return;

    const [first, second] = [...this.#touches.values()];
    const distance = this.#touchDistance();
    const ratio = Math.max(this.#pinchDistance, 1) / Math.max(distance, 1);

    this.#pinchDistance = distance;
    this.#target.zoomBy({ ratio, clientX: (first.x + second.x) / 2 });
  }

  #releaseTouch(pointerId: number) {
    this.#touches.delete(pointerId);

    if (this.#touches.size < 2) this.#pinchDistance = null;
  }

  #endDrag() {
    this.#drag = null;
    this.#dragging = false;
  }
}
