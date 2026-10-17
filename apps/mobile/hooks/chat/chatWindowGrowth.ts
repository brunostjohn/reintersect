import type { ChatGeneration } from "./chatGeneration";
import type { ViewportMetrics } from "./chatViewport";
import type { ChatChainDirection } from "./types";
import { nearEdges } from "./chatViewport";

const CHAT_DIRECTIONS: readonly ChatChainDirection[] = ["older", "newer"];

const NOT_AHEAD: Readonly<Record<ChatChainDirection, boolean>> = { older: false, newer: false };

const provenToward = <TRow, TCursor>(
  current: ChatGeneration<TRow, TCursor>,
  direction: ChatChainDirection,
) => (direction === "older" ? current.startProven : current.endProven);

interface GrowOptions<TRow, TCursor> {
  readonly current: ChatGeneration<TRow, TCursor>;
  readonly metrics: ViewportMetrics;
  readonly version: number;
}

interface GrowOnceOptions<TRow, TCursor> {
  readonly current: ChatGeneration<TRow, TCursor>;
  readonly direction: ChatChainDirection;
  readonly version: number;
}

export class ChatWindowGrowth<TRow, TCursor> {
  #grownAt: Readonly<Record<ChatChainDirection, number>> = { older: -1, newer: -1 };
  #ahead = NOT_AHEAD;

  reset() {
    this.#ahead = NOT_AHEAD;
  }

  grow({ current, metrics, version }: GrowOptions<TRow, TCursor>) {
    const near = nearEdges(metrics);
    if (near.start) this.#growOnce({ current, direction: "older", version });
    if (near.end) this.#growOnce({ current, direction: "newer", version });
  }

  follow({ current, metrics, version }: GrowOptions<TRow, TCursor>) {
    if (nearEdges(metrics).end) this.#growOnce({ current, direction: "newer", version });
  }

  prefetch(current: ChatGeneration<TRow, TCursor>) {
    for (const direction of CHAT_DIRECTIONS) {
      if (this.#ahead[direction] && (provenToward(current, direction) || current.grow(direction))) {
        this.#ahead = { ...this.#ahead, [direction]: false };
      }
    }
  }

  #growOnce({ current, direction, version }: GrowOnceOptions<TRow, TCursor>) {
    if (this.#grownAt[direction] === version || !current.grow(direction)) return;

    this.#grownAt = { ...this.#grownAt, [direction]: version };
    this.#ahead = { ...this.#ahead, [direction]: true };
    this.prefetch(current);
  }
}
