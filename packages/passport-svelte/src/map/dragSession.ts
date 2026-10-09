import type { Point } from "#geometry/types.ts";
import type { DragMove, DragPointer } from "./types";
import { Array } from "effect";

const SLOP_PX = 4;

const NONE = { kind: "none" } as const;

interface DragTrack {
  readonly start: Point;
  readonly last: Point;
  readonly moved: boolean;
}

interface PinchTrack {
  readonly spread: number;
  readonly mid: Point;
}

const pinchOf = (points: ReadonlyMap<number, Point>) => {
  const [first, second] = Array.fromIterable(points.values());

  if (points.size !== 2 || first === undefined || second === undefined) return null;

  return {
    spread: Math.hypot(first.x - second.x, first.y - second.y),
    mid: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
  };
};

export class DragSession {
  readonly #points = new Map<number, Point>();
  #drag: DragTrack | null = null;
  #pinch: PinchTrack | null = null;

  down({ id, x, y }: DragPointer) {
    this.#points.set(id, { x, y });

    if (this.#points.size === 1) this.#drag = { start: { x, y }, last: { x, y }, moved: false };
    if (this.#points.size !== 2) return;

    this.#pinch = pinchOf(this.#points);
    this.#drag = null;
  }

  move({ id, x, y }: DragPointer) {
    if (!this.#points.has(id)) return NONE satisfies DragMove;

    this.#points.set(id, { x, y });

    const previous = this.#pinch;
    const current = pinchOf(this.#points);

    if (previous !== null && current !== null) return this.#pinchStep(previous, current);

    return this.#dragStep({ x, y });
  }

  up({ id, x, y }: DragPointer) {
    const tap = this.#points.delete(id) && this.#drag !== null && !this.#drag.moved;

    this.#release();

    return { tap, x, y };
  }

  cancel(id: number) {
    this.#points.delete(id);
    this.#release();
  }

  #release() {
    this.#drag = null;
    this.#pinch = pinchOf(this.#points);
  }

  #pinchStep(previous: PinchTrack, current: PinchTrack) {
    this.#pinch = current;

    return {
      kind: "pinch",
      mx: current.mid.x,
      my: current.mid.y,
      ratio: previous.spread > 0 ? current.spread / previous.spread : 1,
      dmx: current.mid.x - previous.mid.x,
      dmy: current.mid.y - previous.mid.y,
    } satisfies DragMove;
  }

  #dragStep(at: Point) {
    const drag = this.#drag;

    if (drag === null) return NONE satisfies DragMove;

    const moved = drag.moved || Math.hypot(at.x - drag.start.x, at.y - drag.start.y) > SLOP_PX;

    this.#drag = { ...drag, last: at, moved };

    if (!moved) return NONE satisfies DragMove;

    return { kind: "pan", dx: at.x - drag.last.x, dy: at.y - drag.last.y } satisfies DragMove;
  }
}
