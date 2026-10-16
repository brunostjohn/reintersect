export type SizeCallback = (entry: ResizeObserverEntry) => void;

const subscribers = new WeakMap<Element, Set<SizeCallback>>();

const observers = new WeakMap<typeof ResizeObserver, ResizeObserver>();

const deliver = (entries: ReadonlyArray<ResizeObserverEntry>) => {
  for (const entry of entries) {
    for (const callback of subscribers.get(entry.target) ?? []) callback(entry);
  }
};

const sharedObserver = () => {
  const known = observers.get(ResizeObserver);

  if (known !== undefined) return known;

  const observer = new ResizeObserver(deliver);

  observers.set(ResizeObserver, observer);

  return observer;
};

export const observeSize = (element: Element, callback: SizeCallback) => {
  if (typeof ResizeObserver === "undefined") return () => undefined;

  const observer = sharedObserver();
  const callbacks = subscribers.get(element) ?? new Set<SizeCallback>();

  callbacks.add(callback);
  subscribers.set(element, callbacks);
  observer.observe(element);

  return () => {
    callbacks.delete(callback);
    if (callbacks.size > 0) return;

    subscribers.delete(element);
    observer.unobserve(element);
  };
};

export interface ElementBox {
  readonly width: number;
  readonly height: number;
}

export const boxOf = (element: HTMLElement): ElementBox => ({
  width: element.offsetWidth,
  height: element.offsetHeight,
});

export const sameBox = (left: ElementBox | undefined, right: ElementBox) =>
  left !== undefined && left.width === right.width && left.height === right.height;
