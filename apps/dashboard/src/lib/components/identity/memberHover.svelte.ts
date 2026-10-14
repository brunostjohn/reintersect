export const MEMBER_HOVER_OPEN_DELAY_MS = 750;
export const MEMBER_HOVER_CLOSE_DELAY_MS = 120;

export class MemberHoverState {
  #open = $state(false);
  #mounted = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;
  anchor = $state<HTMLElement | null>(null);
  card = $state<HTMLElement | null>(null);

  get open() {
    return this.#open;
  }

  get mounted() {
    return this.#mounted;
  }

  cancel = () => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  };

  #schedule = (next: boolean, delay: number) => {
    this.cancel();
    this.#timer = setTimeout(() => this.setOpen(next), delay);
  };

  #contains = (target: EventTarget | null) =>
    target instanceof Node && Boolean(this.anchor?.contains(target) || this.card?.contains(target));

  #scheduleClose = () => {
    if (this.#open) {
      this.#schedule(false, MEMBER_HOVER_CLOSE_DELAY_MS);
      return;
    }

    this.cancel();
  };

  setOpen = (next: boolean) => {
    this.cancel();
    this.#open = next;
    if (next) this.#mounted = true;
  };

  enter = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;

    if (this.#open) {
      this.cancel();
      return;
    }

    this.#schedule(true, MEMBER_HOVER_OPEN_DELAY_MS);
  };

  leave = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;

    if (this.#contains(event.relatedTarget)) {
      this.cancel();
      return;
    }

    this.#scheduleClose();
  };

  focus = (event: FocusEvent) => {
    if (!(event.currentTarget instanceof Element && event.currentTarget.matches(":focus-visible")))
      return;

    this.#schedule(true, MEMBER_HOVER_OPEN_DELAY_MS);
  };

  blur = (event: FocusEvent) => {
    if (this.#contains(event.relatedTarget)) return;

    this.#scheduleClose();
  };

  dismiss = () => {
    this.setOpen(false);
  };
}

export class MemberHover extends MemberHoverState {
  constructor() {
    super();

    $effect(() => () => this.cancel());
  }
}
