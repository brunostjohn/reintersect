import type { StoryPassageSegment } from "@reintersect/tiptap/isomorphic";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type {
  AnchorHighlightController,
  AnchorHighlightEntry,
  AnchorHighlightOptions,
  ResolvedAnchorHighlight,
} from "#svelte/staticRenderer/anchorHighlights.ts";
import type {
  PassageAnchorEntry,
  PassageAnchorsMeta,
  PassageAnchorsState,
  PlacedPassage,
} from "./types.ts";
import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Record, Schema } from "effect";
import {
  ANCHOR_HIGHLIGHT_FLASH_MS,
  ANCHOR_HIGHLIGHT_PREVIEW_NAME,
  supportsAnchorHighlights,
} from "#svelte/staticRenderer/anchorHighlights.ts";
import {
  PASSAGE_ANCHOR_CLASS,
  PASSAGE_ANCHOR_KEY_ATTRIBUTE,
  PASSAGE_ANCHORS_KEY,
  placedPassages,
} from "./passageAnchorState.ts";

export interface CreateEditorAnchorControllerOptions extends AnchorHighlightOptions {
  readonly editor: Editor;
}

type PassageNotice = "resolved" | "layout";

interface ResolvedSnapshot {
  readonly state: PassageAnchorsState;
  readonly resolved: ReadonlyArray<ResolvedAnchorHighlight>;
}

const sameSegments = Array.getEquivalence<StoryPassageSegment>(
  (a, b) => a.from === b.from && a.to === b.to,
);

const samePlacements = Array.getEquivalence<PlacedPassage>(
  (a, b) => a.key === b.key && sameSegments(a.segments, b.segments),
);

const placedIn = (state: PassageAnchorsState | undefined) =>
  state === undefined ? [] : placedPassages(state);

const measurePassages = (root: HTMLElement) =>
  pipe(
    Array.fromIterable(root.querySelectorAll(`.${PASSAGE_ANCHOR_CLASS}`)),
    Array.groupBy((element) => element.getAttribute(PASSAGE_ANCHOR_KEY_ATTRIBUTE) ?? ""),
    Record.map((elements) =>
      Array.filter(
        Array.flatMap(elements, (element) => Array.fromIterable(element.getClientRects())),
        (rect) => rect.width > 0 && rect.height > 0,
      ),
    ),
  );

class EditorPassageAnchors implements AnchorHighlightController {
  readonly #editor: Editor;
  readonly #onResolvedChange: AnchorHighlightOptions["onResolvedChange"];
  readonly #onLayoutChange: AnchorHighlightOptions["onLayoutChange"];
  readonly #flashing = new Map<string, ReturnType<typeof setTimeout>>();
  #entries: ReadonlyArray<PassageAnchorEntry> = [];
  #active: string | null = null;
  #seen: PassageAnchorsState | undefined;
  #seenDoc: Node | undefined;
  #snapshot: ResolvedSnapshot | null = null;
  #measured: Record.ReadonlyRecord<string, ReadonlyArray<DOMRect>> | null = null;
  #preview: Range | null = null;
  #notice: PassageNotice | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #watching = false;
  #destroyed = false;

  constructor({ editor, onResolvedChange, onLayoutChange }: CreateEditorAnchorControllerOptions) {
    this.#editor = editor;
    this.#onResolvedChange = onResolvedChange;
    this.#onLayoutChange = onLayoutChange;
    editor.on("transaction", this.#observe);
    editor.on("mount", this.#attach);
    editor.on("unmount", this.#detach);
    if (!editor.isDestroyed) this.#attach();
  }

  get resolved() {
    const state = this.#state();
    if (this.#destroyed || this.#editor.isDestroyed || state === undefined) return [];

    const snapshot = pipe(
      Option.fromNullable(this.#snapshot),
      Option.filter((current) => current.state === state),
      Option.getOrElse(() => ({ state, resolved: this.#rangesFor(placedPassages(state)) })),
    );

    this.#snapshot = snapshot;
    return snapshot.resolved;
  }

  setEntries = (entries: ReadonlyArray<AnchorHighlightEntry>) => {
    if (this.#destroyed) return;

    this.#entries = Array.filterMap(entries, ({ key, anchor }) =>
      Option.map(Schema.decodeUnknownOption(StoryPassageAnchorSchema)(anchor), (passage) => ({
        key,
        anchor: passage,
      })),
    );
    this.#watch(this.#mounted() && this.#entries.length > 0);
    this.#dispatch({ entries: this.#entries });
  };

  setActive = (key: string | null) => {
    if (this.#destroyed || this.#active === key) return;

    this.#active = key;
    this.#dispatch({ active: key });
  };

  hitTest = (clientX: number, clientY: number) =>
    pipe(
      Array.findFirst(placedIn(this.#state()), ({ key }) =>
        this.rectsFor(key).some(
          (rect) =>
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom,
        ),
      ),
      Option.map(({ key }) => key),
      Option.getOrNull,
    );

  rectsFor = (key: string) =>
    pipe(
      Record.get(this.#measurements(), key),
      Option.getOrElse((): ReadonlyArray<DOMRect> => []),
    );

  flash = (key: string) => {
    if (this.#destroyed) return;

    clearTimeout(this.#flashing.get(key));
    this.#flashing.set(
      key,
      setTimeout(() => {
        this.#flashing.delete(key);
        this.#dispatch({ flashing: Array.fromIterable(this.#flashing.keys()) });
      }, ANCHOR_HIGHLIGHT_FLASH_MS),
    );
    this.#dispatch({ flashing: Array.fromIterable(this.#flashing.keys()) });
  };

  setPreview = (range: Range | null) => {
    if (supportsAnchorHighlights()) {
      const highlight = CSS.highlights.get(ANCHOR_HIGHLIGHT_PREVIEW_NAME) ?? new Highlight();

      if (this.#preview !== null) highlight.delete(this.#preview);
      if (range !== null) highlight.add(range);
      if (highlight.size === 0) CSS.highlights.delete(ANCHOR_HIGHLIGHT_PREVIEW_NAME);
      else CSS.highlights.set(ANCHOR_HIGHLIGHT_PREVIEW_NAME, highlight);
    }

    this.#preview = range;
  };

  destroy = () => {
    if (this.#destroyed) return;

    this.#editor.off("transaction", this.#observe);
    this.#editor.off("mount", this.#attach);
    this.#editor.off("unmount", this.#detach);
    this.setPreview(null);
    this.#watch(false);
    for (const timer of this.#flashing.values()) clearTimeout(timer);
    this.#flashing.clear();
    this.#dispatch({ entries: [], active: null, flashing: [] });
    this.#destroyed = true;
    this.#snapshot = null;
    this.#measured = null;
    this.#notice = null;
  };

  #state = () => PASSAGE_ANCHORS_KEY.getState(this.#editor.state);

  #mounted = () => !this.#editor.isDestroyed;

  #attach = () => {
    this.#seen = this.#state();
    this.#seenDoc = this.#editor.state.doc;
    this.#watch(this.#entries.length > 0);
    this.#dispatch({
      entries: this.#entries,
      active: this.#active,
      flashing: Array.fromIterable(this.#flashing.keys()),
    });
  };

  #detach = () => {
    this.#watch(false);
    this.#seen = undefined;
    this.#snapshot = null;
    this.#measured = null;
  };

  #rangesFor = (placed: ReadonlyArray<PlacedPassage>) => {
    const { view } = this.#editor;

    return Array.map(placed, ({ key, segments }) => {
      const start = view.domAtPos(Array.headNonEmpty(segments).from, 1);
      const end = view.domAtPos(Array.lastNonEmpty(segments).to, -1);
      const range = view.dom.ownerDocument.createRange();

      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);

      return { key, range };
    });
  };

  #measurements = () => {
    if (this.#destroyed || !this.#mounted()) {
      return Record.empty<string, ReadonlyArray<DOMRect>>();
    }

    this.#measured ??= measurePassages(this.#editor.view.dom);
    return this.#measured;
  };

  #dispatch = (meta: PassageAnchorsMeta) => {
    if (this.#destroyed || !this.#mounted()) return;

    const { view } = this.#editor;
    view.dispatch(view.state.tr.setMeta(PASSAGE_ANCHORS_KEY, meta));
  };

  #observe = () => {
    const before = this.#seen;
    const after = this.#state();
    const { doc } = this.#editor.state;
    const docChanged = doc !== this.#seenDoc;

    this.#seen = after;
    this.#seenDoc = doc;
    if (after === undefined || before === after) return;

    this.#measured = null;
    if (!samePlacements(placedIn(before), placedPassages(after))) this.#notify("resolved");
    else if (docChanged) this.#notify("layout");
  };

  #notify = (notice: PassageNotice) => {
    const scheduled = this.#notice !== null;
    this.#notice = this.#notice === "resolved" ? "resolved" : notice;
    if (scheduled) return;

    queueMicrotask(this.#flushNotice);
  };

  #flushNotice = () => {
    const notice = this.#notice;
    this.#notice = null;
    if (this.#destroyed) return;

    if (notice === "resolved") this.#onResolvedChange?.(this.resolved);
    if (notice === "layout") this.#onLayoutChange?.();
  };

  #invalidateMeasurements = () => {
    this.#measured = null;
  };

  #relayout = () => {
    if (!this.#watching) return;

    this.#measured = null;
    this.#notify("layout");
  };

  #watch = (enabled: boolean) => {
    if (enabled === this.#watching) return;

    this.#watching = enabled;
    if (enabled) {
      if (typeof ResizeObserver === "function") {
        this.#resizeObserver = new ResizeObserver(this.#relayout);
        this.#resizeObserver.observe(this.#editor.view.dom);
      }
      if ("fonts" in document) void document.fonts.ready.then(this.#relayout);
      document.addEventListener("scroll", this.#invalidateMeasurements, {
        capture: true,
        passive: true,
      });
      window.addEventListener("resize", this.#relayout, { passive: true });
      return;
    }

    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    document.removeEventListener("scroll", this.#invalidateMeasurements, { capture: true });
    window.removeEventListener("resize", this.#relayout);
  };
}

export const createEditorAnchorController = (
  options: CreateEditorAnchorControllerOptions,
): AnchorHighlightController => new EditorPassageAnchors(options);
