import { on } from "svelte/events";

const CALM_VELOCITY_PX_PER_MS = 1.5;
const CALM_AFTER_MS = 120;
const MAX_VELOCITY_WINDOW_MS = 100;

export class ScrollCalm {
  #calm = $state(true);

  constructor(getElement: () => HTMLElement | null) {
    $effect(() => {
      const element = getElement();
      if (!element) return;

      let lastTop = element.scrollTop;
      let lastTime = performance.now();
      let timeout = 0;

      const onScroll = () => {
        const now = performance.now();
        const elapsed = Math.min(now - lastTime, MAX_VELOCITY_WINDOW_MS);
        const velocity = elapsed === 0 ? 0 : Math.abs(element.scrollTop - lastTop) / elapsed;
        lastTop = element.scrollTop;
        lastTime = now;
        if (velocity < CALM_VELOCITY_PX_PER_MS) return;

        this.#calm = false;
        clearTimeout(timeout);
        timeout = window.setTimeout(() => {
          this.#calm = true;
        }, CALM_AFTER_MS);
      };

      const off = on(element, "scroll", onScroll, { passive: true });
      return () => {
        off();
        clearTimeout(timeout);
      };
    });
  }

  get calm() {
    return this.#calm;
  }
}
