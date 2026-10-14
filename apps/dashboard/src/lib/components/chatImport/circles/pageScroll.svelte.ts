import type { Attachment } from "svelte/attachments";
import { Option } from "effect";
import { untrack } from "svelte";
import { originWithin, pageScrollerOf } from "$lib/components/pageRows/pageScroll.svelte";

interface FollowOptions {
  readonly drilledNow: boolean;
  readonly page: HTMLElement | null;
  readonly root: HTMLElement | null;
}

export interface PageScrollOptions {
  readonly narrow: () => boolean;
  readonly drilled: () => boolean;
}

export class PageScroll {
  readonly #narrow: () => boolean;
  readonly #drilled: () => boolean;

  #root = $state.raw<HTMLElement | null>(null);
  #scroller = $state.raw<HTMLElement | null>(null);
  #listOffset = 0;
  #wasDrilled: Option.Option<boolean> = Option.none();

  constructor({ narrow, drilled }: PageScrollOptions) {
    this.#narrow = narrow;
    this.#drilled = drilled;

    $effect(() => {
      const drilledNow = drilled();
      const page = this.#paged;
      const root = this.#root;

      untrack(() => this.#follow({ drilledNow, page, root }));
    });
  }

  get #paged() {
    return this.#narrow() ? this.#scroller : null;
  }

  get waiting() {
    return this.#narrow() && this.#scroller === null;
  }

  get nav() {
    return this.#drilled() ? null : this.#paged;
  }

  get detail() {
    return this.#drilled() ? this.#paged : null;
  }

  root: Attachment<HTMLElement> = (node) => {
    this.#scroller = pageScrollerOf(node);
    this.#root = node;

    return () => {
      this.#root = null;
      this.#scroller = null;
    };
  };

  #follow = ({ drilledNow, page, root }: FollowOptions) => {
    const changed = Option.exists(this.#wasDrilled, (before) => before !== drilledNow);

    this.#wasDrilled = Option.some(drilledNow);
    if (!changed || page === null || root === null) return;

    if (!drilledNow) {
      page.scrollTop = this.#listOffset;
      return;
    }

    this.#listOffset = page.scrollTop;
    page.scrollTop = Math.min(page.scrollTop, originWithin(page, root));
  };
}
