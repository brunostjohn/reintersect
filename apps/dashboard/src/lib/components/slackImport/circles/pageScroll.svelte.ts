import type { Attachment } from "svelte/attachments";
import { Array, Option, pipe } from "effect";
import { untrack } from "svelte";

interface ScrollInstance {
  readonly scrollElement: HTMLElement | null;
  readonly targetWindow: (Window & typeof globalThis) | null;
}

interface ViewportRect {
  readonly width: number;
  readonly height: number;
}

const SCROLL_SETTLE_MS = 150;

const PASSIVE = { passive: true } as const;

const scrollsVertically = (element: HTMLElement) =>
  /auto|scroll/.test(getComputedStyle(element).overflowY);

const ancestorsOf = (node: HTMLElement) =>
  Array.unfold(node.parentElement, (parent) =>
    parent === null ? Option.none() : Option.some([parent, parent.parentElement] as const),
  );

const isRootScroller = (element: HTMLElement) => element === element.ownerDocument.documentElement;

export const pageScrollerOf = (node: HTMLElement) =>
  pipe(
    Array.findFirst(ancestorsOf(node), scrollsVertically),
    Option.getOrElse(() => node.ownerDocument.documentElement),
  );

export const originWithin = (scroller: HTMLElement, node: Element) => {
  const viewportTop = isRootScroller(scroller)
    ? 0
    : scroller.getBoundingClientRect().top + scroller.clientTop;

  return node.getBoundingClientRect().top - viewportTop + scroller.scrollTop;
};

export const revealWithin = (scroller: HTMLElement, node: Element) => {
  const top = originWithin(scroller, node);
  const viewport = isRootScroller(scroller)
    ? (scroller.ownerDocument.defaultView?.innerHeight ?? scroller.clientHeight)
    : scroller.clientHeight;
  const lowest = top + node.getBoundingClientRect().height - viewport;

  scroller.scrollTop = Math.max(lowest, Math.min(scroller.scrollTop, top));
};

const observeRootRect = (instance: ScrollInstance, report: (rect: ViewportRect) => void) => {
  const view = instance.targetWindow;

  if (view === null) return;

  const measure = () => report({ width: view.innerWidth, height: view.innerHeight });

  measure();
  view.addEventListener("resize", measure, PASSIVE);

  return () => view.removeEventListener("resize", measure);
};

const observeRootOffset = (
  instance: ScrollInstance,
  report: (offset: number, isScrolling: boolean) => void,
) => {
  const element = instance.scrollElement;
  const view = instance.targetWindow;

  if (element === null || view === null) return;

  const settle = { timer: 0 };

  const onScroll = () => {
    report(element.scrollTop, true);
    view.clearTimeout(settle.timer);
    settle.timer = view.setTimeout(() => report(element.scrollTop, false), SCROLL_SETTLE_MS);
  };

  view.addEventListener("scroll", onScroll, PASSIVE);

  return () => {
    view.clearTimeout(settle.timer);
    view.removeEventListener("scroll", onScroll);
  };
};

const ROOT_SCROLL_IO = {
  observeElementRect: observeRootRect,
  observeElementOffset: observeRootOffset,
};

export const pageScrollIO = (scroller: HTMLElement) =>
  isRootScroller(scroller) ? ROOT_SCROLL_IO : {};

const layoutParents = (node: HTMLElement, scroller: HTMLElement) =>
  Array.takeWhile(ancestorsOf(node), (parent) => parent !== scroller.parentElement);

export class ListOrigin {
  #origin = $state(0);

  constructor(scroller: () => HTMLElement | null, list: () => HTMLElement | undefined) {
    $effect(() => {
      const page = scroller();
      const node = list();

      if (page === null || node === undefined) return;

      const measure = () => {
        this.#origin = originWithin(page, node);
      };
      const Observer = node.ownerDocument.defaultView?.ResizeObserver;

      measure();
      if (Observer === undefined) return;

      const observer = new Observer(measure);

      for (const parent of layoutParents(node, page)) {
        for (const child of parent.children) observer.observe(child);
      }

      return () => observer.disconnect();
    });
  }

  get current() {
    return this.#origin;
  }
}

interface FollowOptions {
  readonly drilledNow: boolean;
  readonly page: HTMLElement | null;
  readonly root: HTMLElement | null;
}

export interface PageScrollOptions {
  readonly narrow: () => boolean;
  readonly drilled: () => boolean;
}

export class PageScroll {
  readonly #narrow: () => boolean;
  readonly #drilled: () => boolean;

  #root = $state.raw<HTMLElement | null>(null);
  #scroller = $state.raw<HTMLElement | null>(null);
  #listOffset = 0;
  #wasDrilled: Option.Option<boolean> = Option.none();

  constructor({ narrow, drilled }: PageScrollOptions) {
    this.#narrow = narrow;
    this.#drilled = drilled;

    $effect(() => {
      const drilledNow = drilled();
      const page = this.#paged;
      const root = this.#root;

      untrack(() => this.#follow({ drilledNow, page, root }));
    });
  }

  get #paged() {
    return this.#narrow() ? this.#scroller : null;
  }

  get waiting() {
    return this.#narrow() && this.#scroller === null;
  }

  get nav() {
    return this.#drilled() ? null : this.#paged;
  }

  get detail() {
    return this.#drilled() ? this.#paged : null;
  }

  root: Attachment<HTMLElement> = (node) => {
    this.#scroller = pageScrollerOf(node);
    this.#root = node;

    return () => {
      this.#root = null;
      this.#scroller = null;
    };
  };

  #follow = ({ drilledNow, page, root }: FollowOptions) => {
    const changed = Option.exists(this.#wasDrilled, (before) => before !== drilledNow);

    this.#wasDrilled = Option.some(drilledNow);
    if (!changed || page === null || root === null) return;

    if (!drilledNow) {
      page.scrollTop = this.#listOffset;
      return;
    }

    this.#listOffset = page.scrollTop;
    page.scrollTop = Math.min(page.scrollTop, originWithin(page, root));
  };
}
