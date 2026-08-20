import type { Attachment } from "svelte/attachments";

const WHEEL_STEP_PX = 40;
const WHEEL_IDLE_MS = 260;
const SWIPE_COMMIT_PX = 64;
const SWIPE_RESISTANCE = 0.35;

interface ImageFlickOptions {
  readonly step: (direction: 1 | -1) => void;
  readonly canStep: (direction: 1 | -1) => boolean;
}

const swipeDirection = (dragPx: number) => {
  if (dragPx <= -SWIPE_COMMIT_PX) return 1;
  if (dragPx >= SWIPE_COMMIT_PX) return -1;

  return undefined;
};

export class ImageFlick {
  dragPx = $state(0);
  isDragging = $state(false);

  readonly #options: ImageFlickOptions;
  #wheelPx = 0;
  #wheelLocked = false;
  #wheelIdleTimer: ReturnType<typeof setTimeout> | undefined;
  #pointerId: number | undefined;
  #startX = 0;
  #startY = 0;

  constructor(options: ImageFlickOptions) {
    this.#options = options;
  }

  readonly attachment: Attachment<HTMLElement> = (element) => {
    this.dragPx = 0;
    this.isDragging = false;

    const endDrag = (direction: 1 | -1 | undefined) => {
      if (direction !== undefined && this.#options.canStep(direction))
        this.#options.step(direction);

      this.#pointerId = undefined;
      this.dragPx = 0;
      this.isDragging = false;
    };

    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;

      event.preventDefault();
      clearTimeout(this.#wheelIdleTimer);
      this.#wheelIdleTimer = setTimeout(() => {
        this.#wheelLocked = false;
        this.#wheelPx = 0;
      }, WHEEL_IDLE_MS);

      if (this.#wheelLocked) return;

      this.#wheelPx += event.deltaX;

      if (Math.abs(this.#wheelPx) < WHEEL_STEP_PX) return;

      const direction = this.#wheelPx > 0 ? 1 : -1;

      this.#wheelPx = 0;
      this.#wheelLocked = this.#options.canStep(direction);

      if (this.#wheelLocked) this.#options.step(direction);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" || !event.isPrimary) return;

      this.#pointerId = event.pointerId;
      this.#startX = event.clientX;
      this.#startY = event.clientY;
      this.isDragging = true;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== this.#pointerId) return;

      const deltaX = event.clientX - this.#startX;
      const deltaY = event.clientY - this.#startY;

      if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > SWIPE_COMMIT_PX) {
        endDrag(undefined);

        return;
      }

      const follows = this.#options.canStep(deltaX < 0 ? 1 : -1);

      this.dragPx = follows ? deltaX : deltaX * SWIPE_RESISTANCE;
    };

    const onPointerEnd = (event: PointerEvent) => {
      if (event.pointerId !== this.#pointerId) return;

      endDrag(swipeDirection(this.dragPx));
    };

    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerEnd);
    element.addEventListener("pointercancel", onPointerEnd);

    return () => {
      clearTimeout(this.#wheelIdleTimer);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerEnd);
      element.removeEventListener("pointercancel", onPointerEnd);
    };
  };
}
