import type { RichContentInteractive } from "#svelte/richContentInteractive.ts";
import { Array, Option } from "effect";
import { getContext, setContext, untrack } from "svelte";
import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";

export interface BlockUiLive {
  readonly current: boolean;
  readonly engage: () => void;
}

const BLOCK_UI_LIVE_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-live");

class BlockUiLiveGate implements BlockUiLive {
  #engaged: boolean;
  readonly #current: boolean;

  constructor(row: RichContentInteractive) {
    this.#engaged = $derived.by(() => {
      void row.current;

      return false;
    });
    this.#current = $derived(row.current || this.#engaged);
  }

  get current() {
    return this.#current;
  }

  readonly engage = () => {
    this.#engaged = true;
  };
}

const rowOnly = (row: RichContentInteractive): BlockUiLive => ({
  get current() {
    return row.current;
  },
  engage: () => undefined,
});

export const provideBlockUiLive = () =>
  setContext<BlockUiLive>(BLOCK_UI_LIVE_KEY, new BlockUiLiveGate(useRichContentInteractive()));

export const useBlockUiLive = (): BlockUiLive =>
  getContext<BlockUiLive | undefined>(BLOCK_UI_LIVE_KEY) ?? rowOnly(useRichContentInteractive());

export const HOVER_ENGAGE_REST_MS = 150;

export class HoverEngagement {
  readonly #engage: () => void;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(engage: () => void) {
    this.#engage = engage;

    $effect(() => () => clearTimeout(this.#timer));
  }

  readonly enter = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;

    clearTimeout(this.#timer);
    this.#timer = setTimeout(this.#engage, HOVER_ENGAGE_REST_MS);
  };

  readonly leave = () => {
    clearTimeout(this.#timer);
  };
}

export const openWhenLive = (live: BlockUiLive, open: () => void) => () => {
  live.engage();
  requestAnimationFrame(open);
};

const pathWithin = (root: Element, node: Element): ReadonlyArray<number> => {
  const parent = node.parentElement;

  if (node === root || parent === null) return [];

  return [...pathWithin(root, parent), Array.fromIterable(parent.children).indexOf(node)];
};

const nodeAt = (root: Element, path: ReadonlyArray<number>) =>
  Array.reduce(path, Option.some(root), (node, index) =>
    Option.flatMap(node, (element) => Option.fromNullable(element.children.item(index))),
  );

const focusedPathIn = (root: HTMLElement | undefined) => {
  const focused = document.activeElement;

  if (!(root && focused instanceof Element && focused !== root && root.contains(focused))) {
    return undefined;
  }

  return pathWithin(root, focused);
};

const nothingFocused = () =>
  document.activeElement === null || document.activeElement === document.body;

export class FocusHandoff {
  root = $state<HTMLElement>();
  #path: ReadonlyArray<number> | undefined;

  constructor(live: BlockUiLive) {
    $effect.pre(() => {
      void live.current;
      this.#path = untrack(() => focusedPathIn(this.root));
    });

    $effect(() => {
      void live.current;
      untrack(() => this.#restore());
    });
  }

  #restore() {
    const { root } = this;
    const path = this.#path;

    this.#path = undefined;
    if (root === undefined || path === undefined || !nothingFocused()) return;

    const target = Option.getOrUndefined(nodeAt(root, path));

    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  }
}
