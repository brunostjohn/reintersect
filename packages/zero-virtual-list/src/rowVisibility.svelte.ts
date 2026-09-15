import { getContext, setContext } from "svelte";

const ROW_VISIBILITY_CONTEXT_KEY = "zero-virtual-row-visibility";

export const ROW_INTERACTIVE_OVERSCAN = "800px 0px";
export const ROW_INTERACTIVE_EXIT_OVERSCAN = "1600px 0px";

export type RowVisibilityCallback = (visible: boolean) => void;

export interface RowVisibilityOptions {
  rootMargin?: string;
  threshold?: number;
}

interface VisibilityRegistration {
  callback: RowVisibilityCallback;
  token: symbol;
}

interface PooledObserver {
  observer: IntersectionObserver;
  callbacks: Map<Element, VisibilityRegistration>;
  root: Element | null;
  rootMargin: string;
  threshold: number;
}

export class RowVisibility {
  #defaultRootMargin: string;
  #getRoot: () => Element | null;
  #getViewportInsets: () => { top: number; bottom: number };
  #pools = new Map<string, PooledObserver>();

  constructor(
    defaultRootMargin: string,
    getRoot: () => Element | null = () => null,
    getViewportInsets = () => ({ top: 0, bottom: 0 }),
  ) {
    this.#defaultRootMargin = defaultRootMargin;
    this.#getRoot = getRoot;
    this.#getViewportInsets = getViewportInsets;
  }

  get viewportInsets() {
    return this.#getViewportInsets();
  }

  get root() {
    return this.#getRoot();
  }

  #pool(rootMargin: string, threshold: number) {
    const key = `${rootMargin}|${threshold}`;
    const root = this.#getRoot();
    const existing = this.#pools.get(key);
    if (existing?.root === root) return existing;

    const callbacks = existing?.callbacks ?? new Map<Element, VisibilityRegistration>();
    existing?.observer.disconnect();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const visible =
            entry.isIntersecting && (threshold === 0 || entry.intersectionRatio >= threshold);
          callbacks.get(entry.target)?.callback(visible);
        }
      },
      { root, rootMargin, threshold },
    );
    for (const target of callbacks.keys()) observer.observe(target);

    const pool = { observer, callbacks, root, rootMargin, threshold };
    this.#pools.set(key, pool);

    return pool;
  }

  syncRoot() {
    const root = this.#getRoot();
    for (const pool of [...this.#pools.values()]) {
      if (pool.root !== root) this.#pool(pool.rootMargin, pool.threshold);
    }
  }

  observe(target: Element, onChange: RowVisibilityCallback, options?: RowVisibilityOptions) {
    const rootMargin = options?.rootMargin ?? this.#defaultRootMargin;
    const threshold = options?.threshold ?? 0;
    const key = `${rootMargin}|${threshold}`;
    const pool = this.#pool(rootMargin, threshold);
    const token = Symbol();

    pool.callbacks.set(target, { callback: onChange, token });
    pool.observer.observe(target);

    return () => {
      const current = this.#pools.get(key);
      const active = current?.callbacks.get(target)?.token === token ? current : pool;
      if (active.callbacks.get(target)?.token !== token) return;

      active.callbacks.delete(target);
      active.observer.unobserve(target);
      if (active.callbacks.size > 0) return;

      active.observer.disconnect();
      if (this.#pools.get(key) === active) this.#pools.delete(key);
    };
  }
}

export const provideRowVisibility = (
  rootMargin: string,
  getRoot?: () => Element | null,
  getViewportInsets?: () => { top: number; bottom: number },
) => {
  const visibility = new RowVisibility(rootMargin, getRoot, getViewportInsets);
  if (getRoot) {
    $effect.pre(() => {
      getRoot();
      visibility.syncRoot();
    });
  }
  return setContext(ROW_VISIBILITY_CONTEXT_KEY, visibility);
};

export const useRowVisibility = () =>
  getContext<RowVisibility | undefined>(ROW_VISIBILITY_CONTEXT_KEY);
