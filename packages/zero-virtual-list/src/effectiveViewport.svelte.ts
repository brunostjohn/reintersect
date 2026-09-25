import { on } from "svelte/events";

export interface SafeAreaInsets {
  top: number;
  bottom: number;
}

export type OcclusionEdge = "top" | "bottom";

export interface OcclusionOptions {
  edge: OcclusionEdge;
  element?: HTMLElement;
  height?: number;
}

export interface CenterOffsetOptions {
  targetTop: number;
  targetHeight: number;
  totalSize?: number;
}

export interface EffectiveViewportOptions {
  getScrollElement: () => HTMLElement | null;
  getListElement: () => HTMLElement | null;
  safeArea?: () => SafeAreaInsets;
}

interface Occlusion {
  edge: OcclusionEdge;
  element: HTMLElement | undefined;
  staticHeight: number;
  measured: number;
}

const safeAreaCache: { value: SafeAreaInsets | null } = { value: null };

const probeSafeArea = (scroller: HTMLElement): SafeAreaInsets => {
  if (safeAreaCache.value !== null) return safeAreaCache.value;

  const doc = scroller.ownerDocument;
  const view = doc.defaultView;
  if (view === null) return { top: 0, bottom: 0 };

  const probe = doc.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;" +
    "padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);";
  doc.body.append(probe);
  const style = view.getComputedStyle(probe);
  const top = Number.parseFloat(style.paddingTop);
  const bottom = Number.parseFloat(style.paddingBottom);
  probe.remove();
  safeAreaCache.value = {
    top: Number.isFinite(top) ? top : 0,
    bottom: Number.isFinite(bottom) ? bottom : 0,
  };
  return safeAreaCache.value;
};

const layoutParents = (element: Element | null, scroller: HTMLElement): Element[] => {
  if (element === null || element === scroller || !scroller.contains(element)) return [];

  const parent = element.parentElement;
  return parent === null ? [] : [parent, ...layoutParents(parent, scroller)];
};

export class EffectiveViewport {
  readonly #options: EffectiveViewportOptions;
  readonly #occlusions = new Set<Occlusion>();
  #observer: ResizeObserver | null = null;
  #probedSafeArea: SafeAreaInsets | null = null;
  #height = $state(0);
  #origin = $state(0);
  #safeTop = $state(0);
  #safeBottom = $state(0);
  #topOcclusion = $state(0);
  #bottomOcclusion = $state(0);

  constructor(options: EffectiveViewportOptions) {
    this.#options = options;

    $effect(() => {
      const scroller = options.getScrollElement();
      const list = options.getListElement();
      if (scroller === null) return;

      const observer = new ResizeObserver(() => this.invalidate());
      this.#observer = observer;
      const mutations = new MutationObserver(() => {
        observeLayout();
        this.invalidate();
      });
      const observeLayout = () => {
        observer.disconnect();
        mutations.disconnect();
        const parents = layoutParents(list, scroller);
        const elements = new Set<Element>([
          scroller,
          ...parents.flatMap((parent) => [...parent.children]),
          ...[...this.#occlusions].flatMap(({ element }) =>
            element === undefined ? [] : [element],
          ),
        ]);
        if (list !== null) elements.add(list);
        for (const element of elements) observer.observe(element);
        for (const parent of parents) mutations.observe(parent, { childList: true });
      };
      observeLayout();

      const viewport = scroller.ownerDocument.defaultView?.visualViewport ?? null;
      const offViewport =
        viewport === null
          ? undefined
          : on(viewport, "resize", () => {
              safeAreaCache.value = null;
              this.#probedSafeArea = null;
              this.invalidate();
            });
      this.invalidate();
      return () => {
        this.#observer = null;
        observer.disconnect();
        mutations.disconnect();
        offViewport?.();
      };
    });
  }

  get height() {
    return this.#height;
  }

  get scrollMargin() {
    return this.#origin;
  }

  get scrollPaddingStart() {
    return this.#safeTop + this.#topOcclusion;
  }

  get scrollPaddingEnd() {
    return this.#safeBottom + this.#bottomOcclusion;
  }

  get effectiveHeight() {
    return Math.max(0, this.#height - this.scrollPaddingStart - this.scrollPaddingEnd);
  }

  registerOcclusion({ edge, element, height }: OcclusionOptions): () => void {
    const occlusion: Occlusion = { edge, element, staticHeight: height ?? 0, measured: 0 };
    this.#occlusions.add(occlusion);
    if (element !== undefined) this.#observer?.observe(element);

    occlusion.measured = element === undefined ? occlusion.staticHeight : element.offsetHeight;
    this.#applyOcclusions();
    return () => {
      this.#occlusions.delete(occlusion);
      if (element !== undefined) this.#observer?.unobserve(element);

      this.#applyOcclusions();
    };
  }

  centerOffset({ targetTop, targetHeight, totalSize }: CenterOffsetOptions): number {
    const raw =
      this.scrollMargin +
      targetTop +
      targetHeight / 2 -
      this.scrollPaddingStart -
      this.effectiveHeight / 2;
    const maxOffset =
      totalSize === undefined
        ? Number.POSITIVE_INFINITY
        : Math.max(0, this.scrollMargin + totalSize - this.#height);
    return Math.min(Math.max(0, raw), maxOffset);
  }

  invalidate() {
    const scroller = this.#options.getScrollElement();
    if (scroller === null) return;

    const list = this.#options.getListElement();
    const scrollerRect = scroller.getBoundingClientRect();
    this.#height = scroller.clientHeight;
    this.#origin =
      list === null
        ? 0
        : list.getBoundingClientRect().top -
          scrollerRect.top -
          scroller.clientTop +
          scroller.scrollTop;

    const safe = this.#options.safeArea?.() ?? this.#cachedSafeArea(scroller);
    this.#safeTop = safe.top;
    this.#safeBottom = safe.bottom;

    for (const occlusion of this.#occlusions) {
      occlusion.measured =
        occlusion.element === undefined ? occlusion.staticHeight : occlusion.element.offsetHeight;
    }

    this.#applyOcclusions();
  }

  #applyOcclusions() {
    this.#topOcclusion = this.#sumOcclusion("top");
    this.#bottomOcclusion = this.#sumOcclusion("bottom");
  }

  #cachedSafeArea(scroller: HTMLElement) {
    this.#probedSafeArea ??= probeSafeArea(scroller);
    return this.#probedSafeArea;
  }

  #sumOcclusion(edge: OcclusionEdge) {
    return [...this.#occlusions]
      .filter((occlusion) => occlusion.edge === edge)
      .reduce((total, occlusion) => total + occlusion.measured, 0);
  }
}
