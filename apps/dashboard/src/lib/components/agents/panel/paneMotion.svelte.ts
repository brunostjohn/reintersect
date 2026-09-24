import { prefersReducedMotion } from "svelte/motion";

export type PaneMotionDirection = "open" | "close";

export const PANE_OPEN_MS = 220;
export const PANE_CLOSE_MS = 180;
export const PANE_MOTION_SLACK_MS = 80;

const durationFor = (direction: PaneMotionDirection) =>
  direction === "open" ? PANE_OPEN_MS : PANE_CLOSE_MS;

export const paneGroupContentWidth = (pane: HTMLElement) =>
  Array.from(
    pane.parentElement?.querySelectorAll<HTMLElement>(":scope > [data-pane]") ?? [],
  ).reduce((total, sibling) => total + sibling.getBoundingClientRect().width, 0);

export class PaneMotion {
  direction = $state<PaneMotionDirection>();
  contentWidth = $state<number>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #scopeKey: string | undefined;

  rescope = (key: string | undefined) => {
    if (key === this.#scopeKey) return false;

    this.#scopeKey = key;
    this.finish();

    return true;
  };

  start = (direction: PaneMotionDirection, contentWidth: number) => {
    if (prefersReducedMotion.current) return;

    clearTimeout(this.#timer);
    this.direction = direction;
    this.contentWidth = contentWidth;
    this.#timer = setTimeout(this.finish, durationFor(direction) + PANE_MOTION_SLACK_MS);
  };

  finish = () => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.direction = undefined;
    this.contentWidth = undefined;
  };

  ontransitionend = (event: TransitionEvent) => {
    if (event.propertyName !== "flex-grow") return;
    if (!(event.target instanceof HTMLElement && event.target.hasAttribute("data-pane"))) return;

    this.finish();
  };
}
