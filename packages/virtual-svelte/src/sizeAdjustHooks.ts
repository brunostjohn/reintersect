import type { VirtualItem, Virtualizer } from "@tanstack/virtual-core";

export type SizeAdjustHook = (item: VirtualItem, delta: number) => boolean;

interface Holder {
  hook: SizeAdjustHook;
}

export class SizeAdjustHookStack<TScrollElement extends Element, TItemElement extends Element> {
  readonly #holders: Holder[] = [];
  #base: Virtualizer<TScrollElement, TItemElement>["shouldAdjustScrollPositionOnItemSizeChange"];

  install(instance: Virtualizer<TScrollElement, TItemElement>, hook: SizeAdjustHook): () => void {
    if (this.#holders.length === 0) {
      this.#base = instance.shouldAdjustScrollPositionOnItemSizeChange;
    }

    const holder: Holder = { hook };
    this.#holders.push(holder);
    this.#apply(instance);
    return () => {
      const at = this.#holders.indexOf(holder);
      if (at === -1) return;

      this.#holders.splice(at, 1);
      this.#apply(instance);
    };
  }

  #apply(instance: Virtualizer<TScrollElement, TItemElement>) {
    const top = this.#holders.at(-1);
    instance.shouldAdjustScrollPositionOnItemSizeChange =
      top === undefined ? this.#base : (item, delta) => top.hook(item, delta);
  }
}
