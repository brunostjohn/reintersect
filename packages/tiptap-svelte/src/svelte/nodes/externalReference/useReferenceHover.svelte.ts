import { useIsPhone } from "@reintersect/ui/isMobile";
import { on } from "svelte/events";

const HOVER_OPEN_MS = 700;
const HOVER_CLOSE_MS = 120;
const SIBLING_TRIGGER_SELECTOR =
  '[data-type="externalReference"], [data-type="mention"], a[data-reference-link]';

export class ReferenceHover {
  readonly #isPhone = useIsPhone();
  #open = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;
  trigger = $state<HTMLElement | null>(null);
  card = $state<HTMLElement | null>(null);

  constructor() {
    $effect(() => () => this.#cancel());

    $effect(() => {
      if (!this.#open || this.#isPhone.current) return;

      return on(document, "pointerover", (event) => {
        if (event.pointerType === "touch" || !(event.target instanceof Element)) return;

        const next = event.target.closest(SIBLING_TRIGGER_SELECTOR);

        if (next && next !== this.trigger && !this.card?.contains(next)) this.setOpen(false);
      });
    });
  }

  get open() {
    return this.#open;
  }

  #cancel = () => clearTimeout(this.#timer);

  #contains = (target: EventTarget | null) =>
    target instanceof Node &&
    Boolean(this.trigger?.contains(target) || this.card?.contains(target));

  setOpen = (next: boolean) => {
    this.#cancel();
    this.#open = next;
  };

  pointerEnter = (event: PointerEvent) => {
    if (this.#isPhone.current || event.pointerType === "touch") return;

    this.#cancel();
    if (!this.#open) this.#timer = setTimeout(() => this.setOpen(true), HOVER_OPEN_MS);
  };

  pointerLeave = (event: PointerEvent) => {
    if (this.#isPhone.current || event.pointerType === "touch") return;

    this.#cancel();
    if (this.#contains(event.relatedTarget)) return;

    this.#timer = setTimeout(() => {
      if (!this.#contains(document.activeElement)) this.setOpen(false);
    }, HOVER_CLOSE_MS);
  };

  focus = () => {
    if (!this.#isPhone.current) this.setOpen(true);
  };

  keepFocus = (event: MouseEvent) => {
    event.preventDefault();
  };

  blur = (event: FocusEvent) => {
    if (!(this.#isPhone.current || this.#contains(event.relatedTarget))) this.setOpen(false);
  };

  keydown = (event: KeyboardEvent) => {
    if (this.#isPhone.current || !this.#open) return;

    if (event.key === "Escape") {
      this.trigger?.focus();
      this.setOpen(false);
      event.preventDefault();
      return;
    }
    if (event.key !== "Tab") return;

    const controls = this.card?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
    const first = controls?.[0];
    const last = controls?.[controls.length - 1];

    if (!event.shiftKey && event.target === this.trigger && first) {
      first.focus();
      event.preventDefault();
    } else if (event.shiftKey && event.target === first) {
      this.trigger?.focus();
      event.preventDefault();
    } else if (!event.shiftKey && event.target === last) {
      this.trigger?.focus();
      this.setOpen(false);
    }
  };
}

export const useReferenceHover = () => new ReferenceHover();
