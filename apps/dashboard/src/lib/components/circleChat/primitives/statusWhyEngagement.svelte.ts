import { tick } from "svelte";
import { STATUS_WHY_OPEN_DELAY_MS } from "./StatusWhy.svelte";

interface StatusWhyEngagementOptions {
  readonly open: () => void;
  readonly trigger: () => HTMLElement | null | undefined;
}

export class StatusWhyEngagement {
  readonly #open: () => void;
  readonly #trigger: () => HTMLElement | null | undefined;
  #engaged = $state(false);
  #timer = 0;

  constructor({ open, trigger }: StatusWhyEngagementOptions) {
    this.#open = open;
    this.#trigger = trigger;

    $effect(() => () => window.clearTimeout(this.#timer));
  }

  get engaged() {
    return this.#engaged;
  }

  engage = () => {
    this.#engaged = true;
  };

  hoverIn = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;

    this.#engaged = true;
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(this.#open, STATUS_WHY_OPEN_DELAY_MS);
  };

  hoverOut = () => window.clearTimeout(this.#timer);

  focusIn = (event: FocusEvent) => {
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement && target.matches(":focus-visible"))) return;

    this.#engaged = true;
    void tick().then(() => this.#trigger()?.focus());
  };
}
