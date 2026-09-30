import type { TextReactionSnap } from "$lib/analytics/types";
import type { SelectionAnchorTarget } from "./types.ts";
import { type TextAnchor, textAnchorEquivalence } from "@reintersect/tiptap/isomorphic";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";
import {
  type AnchoredBodyHandle,
  type MagneticSpan,
  readMagneticSpan,
  readRangeAnchor,
  readSelectionAnchor,
  selectionTargetKey,
  withSelectionSnap,
} from "./selectionSnap.ts";

const SELECTION_ANCHOR_CTX_KEY = "selectionAnchorState";

const SELECTION_KEYS = new Set([
  "Shift",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

export type TextReactionPickerSource = "selection_toolbar" | "context_menu";

export interface SelectionSpan {
  readonly range: Range;
  readonly anchor: TextAnchor;
  readonly rect: DOMRect;
  readonly text: string;
}

export interface CurrentSelectionAnchor extends SelectionSpan {
  readonly target: SelectionAnchorTarget;
  readonly container: HTMLElement;
  readonly own: SelectionSpan;
  readonly wordSnapped: boolean;
  readonly magnetic: MagneticSpan | null;
  readonly useOwn: boolean;
  readonly snap: TextReactionSnap;
}

const isSameSelectionAnchor = (left: CurrentSelectionAnchor, right: CurrentSelectionAnchor) =>
  left.container === right.container && textAnchorEquivalence(left.own.anchor, right.own.anchor);

const resetFeedback = (handle: AnchoredBodyHandle) => {
  handle.setSelectionTarget(null);
  handle.setPreview(null);
};

const isSelectionKey = (event: KeyboardEvent) =>
  SELECTION_KEYS.has(event.key) || ((event.metaKey || event.ctrlKey) && event.key === "a");

export class SelectionAnchorState {
  #current = $state.raw<CurrentSelectionAnchor | null>(null);
  #pickerSource = $state<TextReactionPickerSource | null>(null);
  #fineInput = true;
  #primaryPointerDown = false;
  #frame: number | null = null;
  readonly #bodies = new Map<HTMLElement, AnchoredBodyHandle>();
  #feedback: AnchoredBodyHandle | null = null;

  readonly #targetOf = (container: HTMLElement): SelectionAnchorTarget | null =>
    this.#bodies.get(container)?.target() ?? null;

  get current() {
    return this.#current;
  }

  get pickerRequested() {
    return this.#pickerSource !== null;
  }

  get pickerSource() {
    return this.#pickerSource;
  }

  readRange(range: Range) {
    return readRangeAnchor(range, this.#targetOf);
  }

  resolve(anchor: CurrentSelectionAnchor) {
    const current = this.#current;

    return current && isSameSelectionAnchor(anchor, current) ? current : this.#magnetize(anchor);
  }

  requestPicker(anchor: CurrentSelectionAnchor) {
    const resolved = this.resolve(anchor);

    if (resolved !== this.#current) this.#show(resolved);
    this.#pickerSource = "context_menu";
  }

  useOwnSelection(useOwn: boolean) {
    const current = this.#current;
    if (!current?.magnetic || current.useOwn === useOwn) return;

    this.#show(withSelectionSnap(current, { magnetic: current.magnetic, useOwn }));
  }

  registerContainer(container: HTMLElement, handle: AnchoredBodyHandle) {
    this.#bodies.set(container, handle);

    return () => {
      if (this.#bodies.get(container) === handle) this.#bodies.delete(container);
      if (this.#feedback !== handle) return;

      resetFeedback(handle);
      this.#feedback = null;
    };
  }

  setPickerOpen(open: boolean) {
    this.#pickerSource = open ? (this.#pickerSource ?? "selection_toolbar") : null;
  }

  clear() {
    this.#show(null);
    this.#pickerSource = null;
  }

  #magnetize(selection: CurrentSelectionAnchor) {
    const handle = this.#bodies.get(selection.container);
    const magnetic = handle
      ? readMagneticSpan({
          container: selection.container,
          own: selection.own.anchor,
          candidates: handle.anchors(),
        })
      : null;

    return withSelectionSnap(selection, { magnetic, useOwn: false });
  }

  #show(next: CurrentSelectionAnchor | null) {
    const handle = next ? (this.#bodies.get(next.container) ?? null) : null;
    if (this.#feedback !== null && this.#feedback !== handle) resetFeedback(this.#feedback);

    this.#feedback = handle;
    this.#current = next;
    if (!(handle && next)) return;

    const targetKey = selectionTargetKey(next);

    handle.setSelectionTarget(targetKey);
    handle.setPreview(targetKey === null ? next.own.range : null);
  }

  connect(document: Document) {
    const view = document.defaultView;
    if (!view) return () => undefined;

    const read = () => {
      this.#frame = null;
      if (this.#pickerSource !== null) return;

      const next =
        this.#fineInput && !this.#primaryPointerDown
          ? readSelectionAnchor(document.getSelection(), this.#targetOf)
          : null;
      if (next && this.#current && isSameSelectionAnchor(next, this.#current)) return;

      this.#show(next && this.#magnetize(next));
    };
    const schedule = () => {
      this.#frame ??= view.requestAnimationFrame(read);
    };
    const releasePointer = () => {
      this.#primaryPointerDown = false;
      schedule();
    };

    const removers = [
      on(document, "selectionchange", schedule),
      on(
        document,
        "pointerdown",
        (event) => {
          this.#fineInput = event.pointerType === "mouse";
          this.#primaryPointerDown = event.button === 0;
        },
        { capture: true },
      ),
      on(document, "pointerup", releasePointer, { capture: true }),
      on(document, "pointercancel", releasePointer, { capture: true }),
      on(document, "keyup", (event) => {
        if (!isSelectionKey(event)) return;

        this.#fineInput = true;
        schedule();
      }),
    ];

    return () => {
      if (this.#frame !== null) view.cancelAnimationFrame(this.#frame);
      this.#frame = null;
      for (const remove of removers) remove();
    };
  }
}

export const provideSelectionAnchor = () => {
  const state = setContext(SELECTION_ANCHOR_CTX_KEY, new SelectionAnchorState());

  $effect(() => state.connect(document));
  return state;
};

export const useSelectionAnchor = () =>
  getContext<SelectionAnchorState | undefined>(SELECTION_ANCHOR_CTX_KEY);
