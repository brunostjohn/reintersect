import type { RecapDockOptions } from "./types";

export class RecapDock {
  #top = $state(0);
  #height = $state<number | null>(null);

  constructor(options: () => RecapDockOptions) {
    $effect(() => {
      const { active, scroller, frame } = options();

      if (!active || scroller === null || frame === undefined) return;

      const measure = () => {
        const top = Math.max(
          0,
          Math.round(
            frame.getBoundingClientRect().top -
              scroller.getBoundingClientRect().top -
              scroller.clientTop +
              scroller.scrollTop,
          ),
        );

        this.#top = top;
        this.#height = scroller.clientHeight - top;
      };
      const observer = new ResizeObserver(measure);

      observer.observe(scroller);
      measure();

      return () => observer.disconnect();
    });
  }

  get top() {
    return `${this.#top}px`;
  }

  get height() {
    return this.#height === null ? "100dvh" : `${this.#height}px`;
  }
}
