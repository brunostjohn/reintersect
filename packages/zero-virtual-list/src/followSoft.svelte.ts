export const DEFAULT_FOLLOW_SLACK = 600;

export interface FollowSoftOptions {
  getScrollElement: () => HTMLElement | null;
  total: () => number;
  enabled: () => boolean;
  slack?: () => number;
}

export class FollowSoft {
  #lastTotal: number | null = null;

  constructor(options: FollowSoftOptions) {
    $effect(() => {
      const total = options.total();
      const previous = this.#lastTotal;
      this.#lastTotal = total;
      if (previous === null || total <= previous || !options.enabled()) return;

      const scroller = options.getScrollElement();
      if (scroller === null) return;

      const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (distance > (options.slack?.() ?? DEFAULT_FOLLOW_SLACK)) return;

      scroller.scrollTo({ top: scroller.scrollHeight });
    });
  }
}

export const useFollowSoft = (options: FollowSoftOptions) => new FollowSoft(options);
