import { getContext, setContext, untrack } from "svelte";

interface SidebarRankingOptions<T> {
  readonly rows: () => ReadonlyArray<T>;
  readonly paused: () => boolean;
}

export class SidebarRanking<T> {
  #snapshot = $state.raw<ReadonlyArray<T>>();
  readonly #options: SidebarRankingOptions<T>;

  constructor(options: SidebarRankingOptions<T>) {
    this.#options = options;

    $effect(() => {
      if (!(options.paused() && untrack(() => this.#snapshot?.length))) {
        this.#snapshot = options.rows();
      }
    });
  }

  get rows() {
    return this.#options.paused() && this.#snapshot !== undefined
      ? this.#snapshot
      : this.#options.rows();
  }
}

const RANKING_PAUSED = Symbol("sidebar-ranking-paused");

export const provideSidebarRankingPaused = (paused: () => boolean) =>
  setContext(RANKING_PAUSED, paused);

export const useSidebarRankingPaused = () =>
  getContext<(() => boolean) | undefined>(RANKING_PAUSED) ?? (() => false);
