import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  type PartialKeys,
  Virtualizer,
  type VirtualizerOptions,
  windowScroll,
} from "@tanstack/virtual-core";
import { extract } from "runed";

export * from "@tanstack/virtual-core";

function createVirtualizerBase<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
>(
  options: () => VirtualizerOptions<TScrollElement, TItemElement>,
): Virtualizer<TScrollElement, TItemElement> {
  const realOpts = $derived(extract(options));
  const resolvedOptions = { ...realOpts };
  const instance = new Virtualizer(resolvedOptions);

  let virtualItems = $state(instance.getVirtualItems());
  let totalSize = $state(instance.getTotalSize());

  const handler = {
    get(
      target: Virtualizer<TScrollElement, TItemElement>,
      prop: keyof Virtualizer<TScrollElement, TItemElement>,
    ) {
      if (prop === "getVirtualItems") return () => virtualItems;
      if (prop === "getTotalSize") return () => totalSize;
      return Reflect.get(target, prop);
    },
  };

  const virtualizer = new Proxy(instance, handler);
  virtualizer.setOptions(resolvedOptions);

  $effect(() => {
    const cleanup = virtualizer._didMount();
    virtualizer._willUpdate();
    return cleanup;
  });

  $effect(() => {
    virtualizer.setOptions({
      ...resolvedOptions,
      ...realOpts,
      onChange: (instance, sync) => {
        instance._willUpdate();
        virtualItems = instance.getVirtualItems();
        totalSize = instance.getTotalSize();
        realOpts.onChange?.(instance, sync);
      },
    });
    virtualizer.measure();
  });

  return virtualizer;
}

export function createVirtualizer<TScrollElement extends Element, TItemElement extends Element>(
  options: () => PartialKeys<
    VirtualizerOptions<TScrollElement, TItemElement>,
    "observeElementRect" | "observeElementOffset" | "scrollToFn"
  >,
): Virtualizer<TScrollElement, TItemElement> {
  const realOpts = $derived(extract(options));
  const mergedOpts = $derived({
    observeElementRect: observeElementRect,
    observeElementOffset: observeElementOffset,
    scrollToFn: elementScroll,
    ...realOpts,
  });

  return createVirtualizerBase<TScrollElement, TItemElement>(() => mergedOpts);
}

export function createWindowVirtualizer<TItemElement extends Element>(
  options: () => PartialKeys<
    VirtualizerOptions<Window, TItemElement>,
    "getScrollElement" | "observeElementRect" | "observeElementOffset" | "scrollToFn"
  >,
): Virtualizer<Window, TItemElement> {
  const realOpts = $derived(extract(options));
  const mergedOpts = $derived({
    getScrollElement: () => (typeof document !== "undefined" ? window : null),
    observeElementRect: observeWindowRect,
    observeElementOffset: observeWindowOffset,
    scrollToFn: windowScroll,
    initialOffset: () => (typeof document !== "undefined" ? window.scrollY : 0),
    ...realOpts,
  });

  return createVirtualizerBase<Window, TItemElement>(() => mergedOpts);
}
