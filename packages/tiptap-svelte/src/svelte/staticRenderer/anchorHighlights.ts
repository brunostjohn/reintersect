import type { Attachment } from "svelte/attachments";
import { resolveTextAnchor, type TextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { buildAnchorTextIndex } from "./anchorTextWalker";

export const ANCHOR_HIGHLIGHT_NAME = "rei-text-anchor";
export const ANCHOR_HIGHLIGHT_ACTIVE_NAME = "rei-text-anchor-active";
export const ANCHOR_HIGHLIGHT_FLASH_NAME = "rei-text-anchor-flash";
export const ANCHOR_HIGHLIGHT_PREVIEW_NAME = "rei-text-anchor-preview";
export const ANCHOR_HIGHLIGHT_FLASH_MS = 2400;

const HIGHLIGHT_NAMES = [
  ANCHOR_HIGHLIGHT_NAME,
  ANCHOR_HIGHLIGHT_ACTIVE_NAME,
  ANCHOR_HIGHLIGHT_FLASH_NAME,
] as const;

export interface AnchorHighlightEntry {
  readonly key: string;
  readonly anchor: TextAnchor;
}

export interface ResolvedAnchorHighlight {
  readonly key: string;
  readonly range: Range;
}

export interface AnchorHighlightController {
  readonly resolved: readonly ResolvedAnchorHighlight[];
  setEntries(entries: readonly AnchorHighlightEntry[]): void;
  setActive(key: string | null): void;
  hitTest(clientX: number, clientY: number): string | null;
  rectsFor(key: string): readonly DOMRect[];
  flash(key: string): void;
  setPreview(range: Range | null): void;
  destroy(): void;
}

export interface AnchorHighlightOptions {
  readonly onResolvedChange?: (resolved: readonly ResolvedAnchorHighlight[]) => void;
  readonly onLayoutChange?: () => void;
}

export interface CreateAnchorHighlightControllerOptions extends AnchorHighlightOptions {
  readonly container: HTMLElement;
}

interface MeasuredAnchorHighlight {
  readonly key: string;
  readonly rects: readonly DOMRect[];
}

export const supportsAnchorHighlights = () =>
  typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight === "function";

const sharedHighlight = (name: string) => {
  const existing = CSS.highlights.get(name);
  if (existing) return existing;

  const created = new Highlight();
  CSS.highlights.set(name, created);
  return created;
};

const releaseEmptyHighlight = (name: string) => {
  const existing = CSS.highlights.get(name);
  if (existing !== undefined && existing.size === 0) CSS.highlights.delete(name);
};

const resolveEntries = (container: HTMLElement, entries: readonly AnchorHighlightEntry[]) => {
  if (entries.length === 0) return [];

  const index = buildAnchorTextIndex(container);
  const unique = Array.dedupeWith(
    entries,
    (a, b) => a.key === b.key && textAnchorKey(a.anchor) === textAnchorKey(b.anchor),
  );

  return Array.filterMap(unique, ({ key, anchor }) =>
    pipe(
      Option.fromNullable(resolveTextAnchor({ text: index.text, anchor })),
      Option.flatMapNullable(({ start, end }) => index.rangeFromOffsets(start, end)),
      Option.map((range): ResolvedAnchorHighlight => ({ key, range })),
    ),
  );
};

const sameHighlight = (a: ResolvedAnchorHighlight, b: ResolvedAnchorHighlight) =>
  a.key === b.key &&
  a.range.startContainer === b.range.startContainer &&
  a.range.startOffset === b.range.startOffset &&
  a.range.endContainer === b.range.endContainer &&
  a.range.endOffset === b.range.endOffset;

const sameResolution = (
  a: readonly ResolvedAnchorHighlight[],
  b: readonly ResolvedAnchorHighlight[],
) => a.length === b.length && Array.every(Array.zip(a, b), ([x, y]) => sameHighlight(x, y));

const measure = (resolved: readonly ResolvedAnchorHighlight[]) =>
  Array.map(
    resolved,
    ({ key, range }): MeasuredAnchorHighlight => ({
      key,
      rects:
        typeof range.getClientRects === "function"
          ? Array.fromIterable(range.getClientRects())
          : [],
    }),
  );

const containsPoint = (rect: DOMRect, clientX: number, clientY: number) =>
  clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;

class AnchorHighlightPainter implements AnchorHighlightController {
  readonly #container: HTMLElement;
  readonly #onResolvedChange: AnchorHighlightOptions["onResolvedChange"];
  readonly #onLayoutChange: AnchorHighlightOptions["onLayoutChange"];
  readonly #flashing = new Map<string, ReturnType<typeof setTimeout>>();
  #entries: readonly AnchorHighlightEntry[] = [];
  #resolved: readonly ResolvedAnchorHighlight[] = [];
  #active: string | null = null;
  #preview: Range | null = null;
  #measured: readonly MeasuredAnchorHighlight[] | null = null;
  #observer: MutationObserver | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #frame: number | null = null;

  constructor({
    container,
    onResolvedChange,
    onLayoutChange,
  }: CreateAnchorHighlightControllerOptions) {
    this.#container = container;
    this.#onResolvedChange = onResolvedChange;
    this.#onLayoutChange = onLayoutChange;
  }

  get resolved() {
    return this.#resolved;
  }

  setEntries = (entries: readonly AnchorHighlightEntry[]) => {
    this.#entries = entries;
    this.#watch(entries.length > 0);
    this.#resolve();
  };

  setActive = (key: string | null) => {
    this.#unpaint();
    this.#active = key;
    this.#paint();
  };

  hitTest = (clientX: number, clientY: number) =>
    pipe(
      Array.findFirst(this.#measurements(), ({ rects }) =>
        rects.some((rect) => containsPoint(rect, clientX, clientY)),
      ),
      Option.map(({ key }) => key),
      Option.getOrNull,
    );

  rectsFor = (key: string) =>
    pipe(
      Array.findFirst(this.#measurements(), (measured) => measured.key === key),
      Option.map(({ rects }) => rects),
      Option.getOrElse((): readonly DOMRect[] => []),
    );

  flash = (key: string) => {
    clearTimeout(this.#flashing.get(key));
    this.#unpaint();
    this.#flashing.set(
      key,
      setTimeout(() => {
        this.#unpaint();
        this.#flashing.delete(key);
        this.#paint();
      }, ANCHOR_HIGHLIGHT_FLASH_MS),
    );
    this.#paint();
  };

  setPreview = (range: Range | null) => {
    if (supportsAnchorHighlights()) {
      if (this.#preview !== null)
        CSS.highlights.get(ANCHOR_HIGHLIGHT_PREVIEW_NAME)?.delete(this.#preview);
      if (range !== null) sharedHighlight(ANCHOR_HIGHLIGHT_PREVIEW_NAME).add(range);
      releaseEmptyHighlight(ANCHOR_HIGHLIGHT_PREVIEW_NAME);
    }
    this.#preview = range;
  };

  destroy = () => {
    this.#watch(false);
    this.setPreview(null);
    for (const timer of this.#flashing.values()) clearTimeout(timer);
    this.#flashing.clear();
    this.#unpaint();
    this.#entries = [];
    this.#resolved = [];
    this.#measured = null;
  };

  #resolve = () => {
    const next = resolveEntries(this.#container, this.#entries);
    const changed = !sameResolution(this.#resolved, next);

    this.#unpaint();
    this.#resolved = next;
    this.#measured = null;
    this.#paint();

    if (changed) this.#onResolvedChange?.(next);
  };

  #paint = () => {
    if (!supportsAnchorHighlights() || this.#resolved.length === 0) return;

    for (const { key, range } of this.#resolved) {
      sharedHighlight(
        key === this.#active ? ANCHOR_HIGHLIGHT_ACTIVE_NAME : ANCHOR_HIGHLIGHT_NAME,
      ).add(range);
      if (this.#flashing.has(key)) sharedHighlight(ANCHOR_HIGHLIGHT_FLASH_NAME).add(range);
    }
  };

  #unpaint = () => {
    if (!supportsAnchorHighlights() || this.#resolved.length === 0) return;

    for (const name of HIGHLIGHT_NAMES) {
      const highlight = CSS.highlights.get(name);
      if (highlight === undefined) continue;

      for (const { range } of this.#resolved) highlight.delete(range);
      releaseEmptyHighlight(name);
    }
  };

  #measurements = () => {
    this.#measured ??= measure(this.#resolved);
    return this.#measured;
  };

  #invalidateMeasurements = () => {
    this.#measured = null;
  };

  #relayout = () => {
    if (this.#observer === null) return;

    this.#measured = null;
    this.#onLayoutChange?.();
  };

  #schedule = () => {
    this.#measured = null;
    if (this.#frame !== null) return;

    this.#frame = requestAnimationFrame(() => {
      this.#frame = null;
      this.#resolve();
    });
  };

  #watch = (enabled: boolean) => {
    if (enabled === (this.#observer !== null)) return;

    if (enabled) {
      this.#observer = new MutationObserver(this.#schedule);
      this.#observer.observe(this.#container, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      if (typeof ResizeObserver === "function") {
        this.#resizeObserver = new ResizeObserver(this.#relayout);
        this.#resizeObserver.observe(this.#container);
      }
      if ("fonts" in document) void document.fonts.ready.then(this.#relayout);
      document.addEventListener("scroll", this.#invalidateMeasurements, {
        capture: true,
        passive: true,
      });
      window.addEventListener("resize", this.#relayout, { passive: true });
      return;
    }

    this.#observer?.disconnect();
    this.#observer = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    document.removeEventListener("scroll", this.#invalidateMeasurements, { capture: true });
    window.removeEventListener("resize", this.#relayout);
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
  };
}

export const createAnchorHighlightController = (
  options: CreateAnchorHighlightControllerOptions,
): AnchorHighlightController => new AnchorHighlightPainter(options);

export const anchorHighlights =
  (
    getEntries: () => readonly AnchorHighlightEntry[],
    options: AnchorHighlightOptions = {},
  ): Attachment<HTMLElement> =>
  (container) => {
    const controller = createAnchorHighlightController({ ...options, container });
    controller.setEntries(getEntries());

    return () => controller.destroy();
  };
