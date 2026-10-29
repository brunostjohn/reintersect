const TITLE_ROW_SELECTOR = "[data-story-title-row]";

interface StoryTitleSlotsOptions {
  readonly root: () => HTMLElement | null;
  readonly layer: () => HTMLElement | null;
}

export class StoryTitleSlots {
  #top = $state<number | null>(null);
  #bottom = $state<number | null>(null);

  constructor({ root, layer }: StoryTitleSlotsOptions) {
    $effect(() => {
      const container = root();
      const current = layer();

      if (container === null || current === null) return;

      const observer = new ResizeObserver(() => this.#measure(container, current));

      observer.observe(current);
      this.#measure(container, current);

      const row = current.querySelector<HTMLElement>(TITLE_ROW_SELECTOR);

      if (row !== null) observer.observe(row);

      return () => observer.disconnect();
    });
  }

  get titleTop() {
    return this.#top;
  }

  get titleBottom() {
    return this.#bottom;
  }

  #measure(container: HTMLElement, layer: HTMLElement) {
    const row = layer.querySelector<HTMLElement>(TITLE_ROW_SELECTOR);

    if (row === null) {
      this.#top = null;
      this.#bottom = null;
      return;
    }

    const origin = container.getBoundingClientRect().top;
    const box = row.getBoundingClientRect();

    this.#top = box.top - origin;
    this.#bottom = box.bottom - origin;
  }
}
