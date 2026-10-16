import type { TextFit } from "./textFit.ts";
import { on } from "svelte/events";
import { scrollTopRevealing } from "./menuWindow.ts";
import { canvasTextMeasure, fontOf } from "./textFit.ts";

const observeSize = (elements: ReadonlyArray<Element>, read: () => void) => {
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(read);

  for (const element of elements) observer?.observe(element);
  read();

  return () => observer?.disconnect();
};

export class MenuViewport {
  #element = $state.raw<HTMLElement>();
  #scrollTop = $state(0);
  #height = $state(0);

  get scrollTop() {
    return this.#scrollTop;
  }

  get height() {
    return this.#height;
  }

  track = (content: HTMLElement) => {
    const viewport = content.closest<HTMLElement>("[data-scroll-area-viewport]");

    if (viewport === null) return;

    const read = () => {
      this.#scrollTop = viewport.scrollTop;
      this.#height = viewport.clientHeight;
    };
    const offScroll = on(viewport, "scroll", read, { passive: true });
    const offSize = observeSize([viewport], read);

    this.#element = viewport;

    return () => {
      offScroll();
      offSize();
    };
  };

  reveal = (row: HTMLElement | null, index: number) => {
    if (row) row.scrollIntoView({ block: "nearest" });
    else if (this.#element) {
      this.#element.scrollTop = scrollTopRevealing({
        index,
        scrollTop: this.#element.scrollTop,
        viewportHeight: this.#element.clientHeight,
      });
    }
  };

  toTop = () => {
    if (this.#element) this.#element.scrollTop = 0;
  };
}

export class MenuTextFit {
  #fit = $state.raw<TextFit>();

  get current() {
    return this.#fit;
  }

  track = (menu: HTMLElement) => {
    const row = menu.querySelector<HTMLElement>("[data-fit-row]");
    const strip = menu.querySelector<HTMLElement>("[data-fit-strip]");

    if (row === null || strip === null) return;

    const read = () => {
      const measure = canvasTextMeasure(fontOf(row));

      this.#fit =
        measure === undefined
          ? undefined
          : { rowWidth: row.clientWidth, stripWidth: strip.clientWidth, measure };
    };

    void document.fonts?.ready.then(read);

    return observeSize([row, strip], read);
  };
}
