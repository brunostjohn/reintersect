import type { SensorEvent, SensorKind, SensorListener } from "./types";

const SETTLE_QUIET_MS = 150;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

export interface InputSensorsOptions {
  motionQuietMs?: number;
}

const inScrollbarGutter = (element: Element, pointer: PointerEvent) => {
  const rect = element.getBoundingClientRect();
  const gutter = rect.width - element.clientWidth;
  if (gutter <= 0) return false;

  const inline = pointer.clientX - rect.left;
  const view = element.ownerDocument.defaultView;
  const isRtl = view?.getComputedStyle(element).direction === "rtl";
  return isRtl ? inline < gutter : inline >= rect.width - gutter;
};

export class InputSensors {
  #kind = $state<SensorKind | null>(null);
  #momentum = $state(false);
  #settled = $state(true);
  readonly #listeners = new Set<SensorListener>();
  #fingerDown = false;
  #scrolledDuringTouch = false;
  #pointerHeld = false;
  #trackDrag = false;
  #quietTimer: ReturnType<typeof setTimeout> | null = null;
  readonly #motionQuietMs: number;

  constructor({ motionQuietMs = SETTLE_QUIET_MS }: InputSensorsOptions = {}) {
    this.#motionQuietMs = motionQuietMs;
  }

  get kind() {
    return this.#kind;
  }

  get momentum() {
    return this.#momentum;
  }

  get settled() {
    return this.#settled;
  }

  subscribe(listener: SensorListener) {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  attach(element: Element): () => void {
    const owner = element.ownerDocument;
    const onWheel = () => this.#input("wheel");
    const onKeyDown = (event: Event) => {
      if (SCROLL_KEYS.has((event as KeyboardEvent).key)) this.#input("keys");
    };
    const onTouchStart = () => {
      this.#fingerDown = true;
      this.#scrolledDuringTouch = false;
      this.#momentum = false;
      this.#input("touch");
    };
    const onTouchEnd = () => {
      this.#fingerDown = false;
      if (this.#scrolledDuringTouch && this.#quietTimer !== null) {
        this.#momentum = true;
        return;
      }

      this.#maybeSettle();
    };
    const onPointerDown = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType === "touch") return;

      this.#pointerHeld = true;
      if (!inScrollbarGutter(element, pointer)) return;

      this.#trackDrag = true;
      this.#input("trackDrag");
    };
    const onPointerUp = () => {
      this.#pointerHeld = false;
      if (!this.#trackDrag) return;

      this.#trackDrag = false;
      if (this.#quietTimer === null) this.#maybeSettle();
    };
    const onScroll = () => {
      if (this.#fingerDown) this.#scrolledDuringTouch = true;
      if (this.#pointerHeld && !this.#fingerDown && !this.#trackDrag) {
        this.#trackDrag = true;
        this.#input("trackDrag");
      }

      this.#settled = false;
      if (this.#momentum && this.#kind === "touch") this.#input("touch");
      this.#armQuiet();
    };
    const onScrollEnd = () => this.#maybeSettle();

    element.addEventListener("wheel", onWheel, { passive: true });
    element.addEventListener("keydown", onKeyDown);
    element.addEventListener("touchstart", onTouchStart, { passive: true });
    element.addEventListener("touchend", onTouchEnd, { passive: true });
    element.addEventListener("touchcancel", onTouchEnd, { passive: true });
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("scroll", onScroll, { passive: true });
    element.addEventListener("scrollend", onScrollEnd);
    owner.addEventListener("pointerup", onPointerUp);
    owner.addEventListener("pointercancel", onPointerUp);

    return () => {
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("keydown", onKeyDown);
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchend", onTouchEnd);
      element.removeEventListener("touchcancel", onTouchEnd);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("scroll", onScroll);
      element.removeEventListener("scrollend", onScrollEnd);
      owner.removeEventListener("pointerup", onPointerUp);
      owner.removeEventListener("pointercancel", onPointerUp);
      this.#reset();
    };
  }

  #input(kind: SensorKind) {
    if (kind !== "touch") this.#momentum = false;
    this.#kind = kind;
    this.#settled = false;
    this.#emit({ type: "input", kind, momentum: this.#momentum });
  }

  #armQuiet() {
    this.#clearQuiet();
    const motion = this.#kind === null || this.#kind === "touch";
    this.#quietTimer = setTimeout(
      () => {
        this.#quietTimer = null;
        this.#maybeSettle();
      },
      motion ? this.#motionQuietMs : SETTLE_QUIET_MS,
    );
  }

  #maybeSettle() {
    this.#clearQuiet();
    if (this.#fingerDown || this.#trackDrag || this.#settled) return;

    this.#kind = null;
    this.#momentum = false;
    this.#settled = true;
    this.#emit({ type: "settle" });
  }

  #clearQuiet() {
    if (this.#quietTimer === null) return;

    clearTimeout(this.#quietTimer);
    this.#quietTimer = null;
  }

  #reset() {
    this.#clearQuiet();
    this.#fingerDown = false;
    this.#scrolledDuringTouch = false;
    this.#pointerHeld = false;
    this.#trackDrag = false;
    this.#kind = null;
    this.#momentum = false;
    this.#settled = true;
  }

  #emit(event: SensorEvent) {
    for (const listener of this.#listeners) listener(event);
  }
}
