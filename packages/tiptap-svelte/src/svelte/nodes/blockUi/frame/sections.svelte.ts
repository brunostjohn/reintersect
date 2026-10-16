import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const BLOCK_UI_SECTIONS_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-sections");

export class BlockUiSections {
  readonly #open = new SvelteMap<string, boolean>();
  readonly #idPrefix: string;
  readonly #defaults: () => ReadonlyMap<string, boolean>;

  constructor(idPrefix: string, defaults: () => ReadonlyMap<string, boolean>) {
    this.#idPrefix = idPrefix;
    this.#defaults = defaults;
  }

  has(handle: string) {
    return this.#open.has(handle) || this.#defaults().has(handle);
  }

  isOpen(handle: string) {
    return this.#open.get(handle) ?? this.#defaults().get(handle);
  }

  setOpen(handle: string, open: boolean) {
    this.#open.set(handle, open);
  }

  toggle(handle: string) {
    this.#open.set(handle, this.isOpen(handle) !== true);
  }

  regionId(handle: string) {
    return `${this.#idPrefix}-${handle.replace(/^s:/u, "")}`;
  }
}

export const provideBlockUiSections = (sections: BlockUiSections) =>
  setContext(BLOCK_UI_SECTIONS_KEY, sections);

export const useBlockUiSections = () =>
  getContext<BlockUiSections | undefined>(BLOCK_UI_SECTIONS_KEY);
