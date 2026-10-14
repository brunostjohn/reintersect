import { intentLeases, PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import { MemberHoverState } from "./memberHover.svelte";

export class MemberHoverCardState {
  readonly hover = new MemberHoverState();
  #hovered = $state(false);
  #focused = $state(false);
  #pressed = $state(false);
  #rest: ReturnType<typeof setTimeout> | undefined;
  #release: (() => void) | undefined;

  constructor(anchor: HTMLElement) {
    this.hover.anchor = anchor;
  }

  get prefetching() {
    return this.#hovered || this.#focused || this.#pressed;
  }

  #cancelRest = () => {
    clearTimeout(this.#rest);
    this.#rest = undefined;
  };

  #revoke = () => {
    this.#release = undefined;
    this.#cancelRest();
    this.#hovered = false;
    this.#focused = false;
    this.#pressed = false;
  };

  #settle = () => {
    if (this.prefetching) {
      this.#release ??= intentLeases.claim(this.#revoke);
      return;
    }

    this.#release?.();
    this.#release = undefined;
  };

  #rested = () => {
    this.#rest = undefined;
    this.#hovered = true;
    this.#settle();
  };

  pointerEnter = (event: PointerEvent) => {
    this.hover.enter(event);
  };

  pointerMove = (event: PointerEvent) => {
    if (this.#hovered || event.pointerType === "touch") return;
    if (event.movementX === 0 && event.movementY === 0) return;

    this.#cancelRest();
    this.#rest = setTimeout(this.#rested, PREFETCH_INTENT_REST_MS);
  };

  pointerLeave = (event: PointerEvent) => {
    this.#cancelRest();
    this.#hovered = false;
    if (event.isPrimary) this.#pressed = false;
    this.#settle();
    this.hover.leave(event);
  };

  pointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;

    this.#cancelRest();
    this.#pressed = true;
    this.#settle();
  };

  pointerUp = (event: PointerEvent) => {
    if (!event.isPrimary) return;

    this.#pressed = false;
    this.#settle();
  };

  pointerCancel = (event: PointerEvent) => {
    this.#cancelRest();
    this.#hovered = false;
    if (event.isPrimary) this.#pressed = false;
    this.#settle();
  };

  focus = (event: FocusEvent) => {
    this.#focused = true;
    this.#settle();
    this.hover.focus(event);
  };

  blur = (event: FocusEvent) => {
    const { relatedTarget } = event;

    this.#focused =
      relatedTarget instanceof Node && this.hover.anchor?.contains(relatedTarget) === true;
    this.#settle();
    this.hover.blur(event);
  };

  dispose = () => {
    this.hover.cancel();
    this.#cancelRest();
    this.#hovered = false;
    this.#focused = false;
    this.#pressed = false;
    this.#settle();
  };
}
