const SCROLL_SELECTOR = "[data-circle-pane-scroll]";

export const PANE_SCROLL_DRIVEN =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("(animation-timeline: scroll()) and (timeline-scope: --pane-collapse)");

const RESTART_ATTRIBUTE = "data-pane-collapse-restart";

export interface PaneTopLink {
  readonly covered: () => boolean;
  readonly toTop: () => void;
  readonly decisionJump: () => (() => void) | null;
}

export const holdRowsBelow = (node: HTMLElement) => {
  const scroll = node.closest<HTMLElement>(SCROLL_SELECTOR);

  if (scroll === null) return;

  const last: { height: number | null } = { height: null };
  const observer = new ResizeObserver(() => {
    const height = node.offsetHeight;
    const previous = last.height;

    last.height = height;
    if (previous === null) return;

    const scrolledPast = scroll.scrollTop >= previous;
    const delta = height - previous;

    if (scrolledPast && delta !== 0) scroll.scrollTop += delta;
  });

  observer.observe(node);

  return () => observer.disconnect();
};

export const restartCollapse = (root: HTMLElement) => {
  root.setAttribute(RESTART_ATTRIBUTE, "");
  root.getBoundingClientRect();
  root.removeAttribute(RESTART_ATTRIBUTE);
};

export class PaneTop {
  #link = $state.raw<PaneTopLink | null>(null);
  #titleOut = $state(false);
  #handedOff = $state(false);
  #arrived = $state(false);
  #held = $state<boolean | null>(null);
  #barHeight = $state(0);
  #topHeight = $state(0);

  readonly #covered = $derived(this.#link?.covered() ?? false);
  readonly #live = $derived(this.#covered || this.#titleOut || this.#handedOff);

  get pinned() {
    return this.#held ?? this.#live;
  }

  get arriving() {
    return this.pinned || this.#arrived;
  }

  get collapse() {
    if (this.#covered || this.#topHeight === 0 || this.#barHeight === 0) return undefined;

    return this.#held === null ? "live" : "held";
  }

  get morphing() {
    return PANE_SCROLL_DRIVEN && this.collapse !== undefined;
  }

  get barHeight() {
    return this.#barHeight;
  }

  get topHeight() {
    return this.#topHeight;
  }

  get decisionJump() {
    return this.#link?.decisionJump() ?? null;
  }

  toTop = () => this.#link?.toTop();

  hold = (held: boolean) => {
    this.#held = held ? this.#live : null;
  };

  connect = (link: PaneTopLink) => {
    this.#link = link;

    return () => {
      if (this.#link === link) this.#link = null;
    };
  };

  anchor = (node: HTMLElement) => this.#watchAbove(node, (above) => (this.#titleOut = above));

  handoff = (node: HTMLElement) => this.#watchAbove(node, (above) => (this.#handedOff = above));

  arrival = (node: HTMLElement) => this.#watchAbove(node, (above) => (this.#arrived = above));

  measureBar = (node: HTMLElement) => this.#measure(node, (height) => (this.#barHeight = height));

  measureTop = (node: HTMLElement) => this.#measure(node, (height) => (this.#topHeight = height));

  #watchAbove(node: HTMLElement, record: (above: boolean) => void) {
    const root = node.closest<HTMLElement>(SCROLL_SELECTOR);

    if (root === null) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);

        if (entry === undefined) return;

        const top = entry.rootBounds?.top ?? root.getBoundingClientRect().top;

        record(!entry.isIntersecting && entry.boundingClientRect.bottom <= top);
      },
      { root },
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      record(false);
    };
  }

  #measure(node: HTMLElement, record: (height: number) => void) {
    const observer = new ResizeObserver(() => record(node.offsetHeight));

    observer.observe(node);

    return () => observer.disconnect();
  }
}
