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
import { ClampDebt } from "./clampDebt";
import { GestureHold } from "./gestureHold.svelte";
import { NotifyBridge } from "./notifyBridge.svelte";
import { type ClampedWrite, ledgerScrollIO, ScrollWriteLedger } from "./scrollWriteLedger";
import { SizeAdjustHookStack } from "./sizeAdjustHooks";

export type VirtualKey = VirtualItem["key"];

export interface AdapterOptions {
  stationaryReader?: boolean;
}

export type RunesVirtualizerOptions<
  TScrollElement extends Element,
  TItemElement extends Element,
> = PartialKeys<
  VirtualizerOptions<TScrollElement, TItemElement>,
  "observeElementRect" | "observeElementOffset" | "scrollToFn"
> &
  AdapterOptions;

const EMPTY_ITEMS: readonly VirtualItem[] = [];

const currentOffset = <TScrollElement extends Element, TItemElement extends Element>(
  instance: Virtualizer<TScrollElement, TItemElement>,
) => {
  if (instance.scrollOffset !== null) return instance.scrollOffset;

  const { initialOffset } = instance.options;
  return typeof initialOffset === "function" ? initialOffset() : initialOffset;
};

interface AboveFoldHookOptions<TScrollElement extends Element, TItemElement extends Element> {
  instance: Virtualizer<TScrollElement, TItemElement>;
  hold: GestureHold;
}

const aboveFoldHook =
  <TScrollElement extends Element, TItemElement extends Element>({
    instance,
    hold,
  }: AboveFoldHookOptions<TScrollElement, TItemElement>): SizeAdjustHook =>
  (item, delta) => {
    const fold = currentOffset(instance) + instance.scrollAdjustments;
    const above = instance.itemSizeCache.has(item.key) ? item.end <= fold : item.start < fold;
    if (!above) return false;
    if (!hold.defers(instance.isScrolling)) return true;

    hold.absorb(delta);
    return false;
  };

export class RunesVirtualizer<TScrollElement extends Element, TItemElement extends Element> {
  #bridge = new NotifyBridge();
  #ledger = new ScrollWriteLedger();
  #clampDebt = new ClampDebt();
  #hold: GestureHold;
  #sizeAdjustHooks = new SizeAdjustHookStack<TScrollElement, TItemElement>();
  #instance = $state.raw<Virtualizer<TScrollElement, TItemElement> | null>(null);
  #resolved: (VirtualizerOptions<TScrollElement, TItemElement> & AdapterOptions) | null;
  #items: readonly VirtualItem[];
  #totalSize: number;
  #range: { startIndex: number; endIndex: number } | null;
  #offsetAnchor: (() => number | null) | null = null;
  #offsetAnchored = false;

  constructor(options: () => RunesVirtualizerOptions<TScrollElement, TItemElement> | null) {
    this.#hold = new GestureHold({
      element: () => this.scrollElement,
      ledger: () => this.#ledger,
      enabled: () => this.#resolved?.stationaryReader === true,
      onAbsorb: (delta) => {
        const instance = this.#instance;
        if (instance === null) return;

        instance.scrollOffset = currentOffset(instance) + delta;
        this.#bridge.bump();
      },
    });
    this.#resolved = $derived.by(() => {
      const staged = options();
      if (staged === null) return null;

      const { stationaryReader = false, ...core } = staged;
      const base = {
        observeElementRect,
        observeElementOffset,
        scrollToFn: elementScroll,
        ...core,
      };

      return {
        ...base,
        stationaryReader,
        ...ledgerScrollIO({
          ledger: this.#ledger,
          observeElementOffset: base.observeElementOffset,
          scrollToFn: base.scrollToFn,
          ...(stationaryReader
            ? {
                onClamp: (clamp: ClampedWrite) => this.#clampDebt.record(clamp),
                shift: () => this.#hold.shift,
              }
            : {}),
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
      this.#bridge.subscribe();
      const instance = this.#instance;
      const element = instance?.scrollElement ?? null;
      if (instance === null || element === null) return;

      untrack(() => {
        this.#clampDebt.settle({ ledger: this.#ledger, element });
        if (!instance.isScrolling) this.#hold.release();
      });
    });

    $effect(() => {
      const instance = this.#instance;
      if (instance === null) return;

      return instance._didMount();
    });
  }

  #apply({
    stationaryReader,
    ...resolved
  }: VirtualizerOptions<TScrollElement, TItemElement> & AdapterOptions) {
    const instance = this.#instance;
    if (instance === null) {
      const created = new Virtualizer(resolved);
      this.#instance = created;
      if (stationaryReader === true) {
        this.#sizeAdjustHooks.install(
          created,
          aboveFoldHook({ instance: created, hold: this.#hold }),
        );
      }
    } else {
      this.#bridge.guard(() => instance.setOptions(resolved));
      this.#applyOffsetAnchor(instance);
    }

    this.#bridge.bump();
  }

  #applyOffsetAnchor(instance: Virtualizer<TScrollElement, TItemElement>) {
    const target = this.#offsetAnchor?.() ?? null;
    if (target === null) return;

    instance.scrollOffset = target + this.#hold.shift;
    this.#offsetAnchored = true;
  }

  #resyncOffset() {
    const instance = this.#instance;
    const element = instance?.scrollElement;
    if (instance === null || element === null || element === undefined) return;

    const offset = element.scrollTop + this.#hold.shift;
    if (instance.scrollOffset === offset) return;

    instance.scrollOffset = offset;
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
    return instance === null ? 0 : currentOffset(instance);
  }

  get pendingShift() {
    return this.#hold.shift;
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

  anchorOffset(target: () => number | null) {
    this.#offsetAnchor = target;
    this.#offsetAnchored = false;

    return () => {
      if (this.#offsetAnchor === target) this.#offsetAnchor = null;
      if (!this.#offsetAnchored) return;

      this.#offsetAnchored = false;
      this.#resyncOffset();
    };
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

  remeasureElement(node: TItemElement) {
    const instance = this.#instance;
    if (instance === null || !node.isConnected) return;

    const element = node as unknown as HTMLElement;
    const size = instance.options.horizontal ? element.offsetWidth : element.offsetHeight;
    instance.resizeItem(instance.indexFromElement(node), size);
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
