export const ROW_BAND_MARGIN = "800px 0px";

export const ROW_CALM_MS = 150;

type LiveCallback = (live: boolean) => void;

interface BandRow {
  readonly onLive: LiveCallback;
  inBand: boolean;
}

export class StoryRowBand {
  readonly #rows = new Map<Element, BandRow>();
  #observer: IntersectionObserver | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #scrolling = false;

  readonly attach = (scroller: HTMLElement) => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) this.#place(entry.target, entry.isIntersecting);
      },
      { root: scroller, rootMargin: ROW_BAND_MARGIN },
    );
    const onScroll = () => {
      this.#scrolling = true;
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#settle(), ROW_CALM_MS);
    };

    this.#observer = observer;
    for (const element of this.#rows.keys()) observer.observe(element);
    scroller.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      clearTimeout(this.#timer);
      scroller.removeEventListener("scroll", onScroll);
      observer.disconnect();
      this.#observer = undefined;
    };
  };

  readonly observe = (element: Element, onLive: LiveCallback) => {
    this.#rows.set(element, { onLive, inBand: false });
    this.#observer?.observe(element);

    return () => {
      this.#rows.delete(element);
      this.#observer?.unobserve(element);
    };
  };

  #place(element: Element, inBand: boolean) {
    const row = this.#rows.get(element);

    if (row === undefined) return;

    row.inBand = inBand;
    if (!inBand) row.onLive(false);
    else if (!this.#scrolling) row.onLive(true);
  }

  #settle() {
    this.#scrolling = false;

    for (const row of this.#rows.values()) if (row.inBand) row.onLive(true);
  }
}
