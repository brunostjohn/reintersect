import type {
  PartialKeys,
  ScrollToOptions,
  VirtualItem,
  VirtualizerOptions,
} from "@tanstack/virtual-core";
import type { SizeAdjustHook } from "./sizeAdjustHooks";
import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
} from "@tanstack/virtual-core";
import { untrack } from "svelte";
import { NotifyBridge } from "./notifyBridge.svelte";
import { ledgerScrollIO, ScrollWriteLedger } from "./scrollWriteLedger";
import { SizeAdjustHookStack } from "./sizeAdjustHooks";

export type VirtualKey = VirtualItem["key"];

export type RunesVirtualizerOptions<
  TScrollElement extends Element,
  TItemElement extends Element,
> = PartialKeys<
  VirtualizerOptions<TScrollElement, TItemElement>,
  "observeElementRect" | "observeElementOffset" | "scrollToFn"
>;

const EMPTY_ITEMS: readonly VirtualItem[] = [];

export class RunesVirtualizer<TScrollElement extends Element, TItemElement extends Element> {
  #bridge = new NotifyBridge();
  #ledger = new ScrollWriteLedger();
  #sizeAdjustHooks = new SizeAdjustHookStack<TScrollElement, TItemElement>();
  #instance = $state.raw<Virtualizer<TScrollElement, TItemElement> | null>(null);
  #resolved: VirtualizerOptions<TScrollElement, TItemElement> | null;
  #items: readonly VirtualItem[];
  #totalSize: number;
  #range: { startIndex: number; endIndex: number } | null;

  constructor(options: () => RunesVirtualizerOptions<TScrollElement, TItemElement> | null) {
    this.#resolved = $derived.by(() => {
      const staged = options();
      if (staged === null) return null;

      const base = {
        observeElementRect,
        observeElementOffset,
        scrollToFn: elementScroll,
        ...staged,
      };

      return {
        ...base,
        ...ledgerScrollIO({
          ledger: this.#ledger,
          observeElementOffset: base.observeElementOffset,
          scrollToFn: base.scrollToFn,
        }),
        onChange: (instance: Virtualizer<TScrollElement, TItemElement>, sync: boolean) => {
          this.#bridge.notify(sync);
          staged.onChange?.(instance, sync);
        },
      };
    });

    this.#items = $derived.by(() => {
      this.#bridge.subscribe();
      return this.#instance?.getVirtualItems() ?? EMPTY_ITEMS;
    });
    this.#totalSize = $derived.by(() => {
      this.#bridge.subscribe();
      return this.#instance?.getTotalSize() ?? 0;
    });
    this.#range = $derived.by(() => {
      this.#bridge.subscribe();
      return this.#instance?.calculateRange() ?? null;
    });

    $effect.pre(() => {
      const resolved = this.#resolved;
      if (resolved === null) return;

      untrack(() => this.#apply(resolved));
    });

    $effect(() => {
      this.#bridge.subscribe();
      void this.#resolved?.getScrollElement();
      const instance = this.#instance;
      if (instance === null) return;

      untrack(() => this.#bridge.guard(() => instance._willUpdate()));
    });

    $effect(() => {
      const instance = this.#instance;
      if (instance === null) return;

      return instance._didMount();
    });
  }

  #apply(resolved: VirtualizerOptions<TScrollElement, TItemElement>) {
    const instance = this.#instance;
    if (instance === null) {
      this.#instance = new Virtualizer(resolved);
    } else {
      this.#bridge.guard(() => instance.setOptions(resolved));
    }

    this.#bridge.bump();
  }

  get ledger() {
    return this.#ledger;
  }

  get count() {
    this.#bridge.subscribe();
    return this.#instance?.options.count ?? 0;
  }

  get scrollElement(): TScrollElement | null {
    this.#bridge.subscribe();
    return this.#instance?.scrollElement ?? null;
  }

  get isScrolling() {
    this.#bridge.subscribe();
    return this.#instance?.isScrolling ?? false;
  }

  get scrollDirection() {
    this.#bridge.subscribe();
    return this.#instance?.scrollDirection ?? null;
  }

  get scrollOffset() {
    this.#bridge.subscribe();
    const instance = this.#instance;
    if (instance === null) return 0;
    if (instance.scrollOffset !== null) return instance.scrollOffset;

    const { initialOffset } = instance.options;
    return typeof initialOffset === "function" ? initialOffset() : initialOffset;
  }

  get items() {
    return this.#items;
  }

  get totalSize() {
    return this.#totalSize;
  }

  get range() {
    return this.#range;
  }

  keyOf(index: number): VirtualKey | null {
    void this.#resolved;
    const instance = this.#instance;
    return instance === null ? null : instance.options.getItemKey(index);
  }

  startOfIndex(index: number): number | null {
    const instance = this.#instance;
    if (instance === null) return null;

    instance.getTotalSize();
    return instance.measurementsCache[index]?.start ?? null;
  }

  suppressSizeAdjustments(): () => void {
    return this.overrideSizeAdjustment(() => false);
  }

  overrideSizeAdjustment(hook: SizeAdjustHook): () => void {
    const instance = this.#instance;
    if (instance === null) return () => {};

    return this.#sizeAdjustHooks.install(instance, hook);
  }

  takeSnapshot(): readonly VirtualItem[] {
    const instance = this.#instance;
    return instance === null ? [] : instance.takeSnapshot();
  }

  forgetSize(key: VirtualKey) {
    this.#instance?.itemSizeCache.delete(key);
  }

  measureElement(node: TItemElement) {
    const instance = this.#instance;
    if (instance === null) return;

    this.#bridge.guard(() => instance.measureElement(node));
  }

  dropStaleKey(key: VirtualKey, node: TItemElement) {
    const instance = this.#instance;
    if (instance === null) return;

    if (instance.elementsCache.get(key) === node) instance.elementsCache.delete(key);
    instance.itemSizeCache.delete(key);
  }

  releaseElement(node: TItemElement, key: VirtualKey | undefined) {
    const instance = this.#instance;
    if (instance === null) return;

    if (key !== undefined && instance.elementsCache.get(key) === node) {
      instance.elementsCache.delete(key);
      return;
    }

    for (const [cachedKey, cached] of instance.elementsCache) {
      if (cached === node) instance.elementsCache.delete(cachedKey);
    }
  }

  measure() {
    this.#bridge.defer(() => {
      const instance = this.#instance;
      if (instance === null) return;

      this.#bridge.guard(() => instance.measure());
    });
  }

  scrollToIndex(index: number, options?: ScrollToOptions) {
    this.#bridge.defer(() => {
      const instance = this.#instance;
      if (instance === null) return;

      instance.getVirtualItems();
      this.#bridge.guard(() => instance.scrollToIndex(index, options));
    });
  }
}
