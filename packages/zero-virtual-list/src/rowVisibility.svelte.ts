import { getContext, setContext } from "svelte";

const ROW_VISIBILITY_CONTEXT_KEY = "zero-virtual-row-visibility";

export const ROW_INTERACTIVE_OVERSCAN = "800px 0px";
export const ROW_INTERACTIVE_EXIT_OVERSCAN = "1600px 0px";

export type RowVisibilityCallback = (visible: boolean) => void;

export interface RowVisibilityOptions {
  rootMargin?: string;
  threshold?: number;
}

interface PooledObserver {
  observer: IntersectionObserver;
  callbacks: Map<Element, RowVisibilityCallback>;
  root: Element | null;
  rootMargin: string;
  threshold: number;
}

export class RowVisibility {
  #defaultRootMargin: string;
  #getRoot: () => Element | null;
  #pools = new Map<string, PooledObserver>();

  constructor(defaultRootMargin: string, getRoot: () => Element | null = () => null) {
    this.#defaultRootMargin = defaultRootMargin;
    this.#getRoot = getRoot;
  }

  get root() {
    return this.#getRoot();
  }

  #pool(rootMargin: string, threshold: number) {
    const key = `${rootMargin}|${threshold}`;
    const root = this.#getRoot();
    const existing = this.#pools.get(key);
    if (existing?.root === root) return existing;

    const callbacks = existing?.callbacks ?? new Map<Element, RowVisibilityCallback>();
    existing?.observer.disconnect();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          callbacks.get(entry.target)?.(
            entry.isIntersecting && entry.intersectionRatio >= threshold,
          );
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
    const pool = this.#pool(rootMargin, threshold);

    pool.callbacks.set(target, onChange);
    pool.observer.observe(target);

    return () => {
      const key = `${rootMargin}|${threshold}`;
      const current = this.#pools.get(key) ?? pool;
      pool.callbacks.delete(target);
      current.observer.unobserve(target);
      if (pool.callbacks.size === 0) {
        current.observer.disconnect();
        this.#pools.delete(key);
      }
    };
  }
}

export const provideRowVisibility = (rootMargin: string, getRoot?: () => Element | null) => {
  const visibility = new RowVisibility(rootMargin, getRoot);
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
