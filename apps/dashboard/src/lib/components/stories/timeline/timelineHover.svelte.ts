import type { StoryPageRow } from "@reintersect/zero";
import type { CardAnchor } from "./timelineLayout";

const OPEN_DELAY_MS = 450;

const CLOSE_DELAY_MS = 120;

export interface TimelineRowHover {
  readonly story: StoryPageRow;
  readonly clientX: number;
  readonly row: DOMRect;
}

export interface TimelineHoverTarget {
  readonly story: StoryPageRow;
  readonly anchor: CardAnchor;
}

interface FollowRowOptions {
  readonly row: TimelineRowHover | null;
  readonly root: HTMLElement | null;
  readonly blocked: boolean;
}

export class TimelineBarHover {
  #target = $state.raw<TimelineHoverTarget | null>(null);
  #open = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    $effect(() => () => clearTimeout(this.#timer));
  }

  get target() {
    return this.#target;
  }

  get open() {
    return this.#open;
  }

  enter(target: TimelineHoverTarget) {
    clearTimeout(this.#timer);
    this.#target = target;

    if (this.#open) return;

    this.#timer = setTimeout(() => {
      this.#open = true;
    }, OPEN_DELAY_MS);
  }

  followRow({ row, root, blocked }: FollowRowOptions) {
    if (row === null) {
      this.leave();
      return;
    }

    if (blocked || root === null) return;

    const box = root.getBoundingClientRect();

    this.enter({
      story: row.story,
      anchor: {
        x: row.clientX - box.left,
        top: row.row.top - box.top,
        bottom: row.row.bottom - box.top,
      },
    });
  }

  leave() {
    clearTimeout(this.#timer);

    if (!this.#open) {
      this.dismiss();
      return;
    }

    this.#timer = setTimeout(() => this.dismiss(), CLOSE_DELAY_MS);
  }

  dismiss() {
    clearTimeout(this.#timer);
    this.#open = false;
    this.#target = null;
  }
}
