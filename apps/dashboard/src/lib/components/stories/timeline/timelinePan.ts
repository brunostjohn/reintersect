export const WHEEL_GESTURE_GAP_MS = 100;

export const WHEEL_SWITCH_MIN_PX = 6;

export const WHEEL_SWITCH_RATIO = 2;

export const TIMELINE_GLIDE_MS = 180;

export type WheelAxis = "x" | "y";

interface WheelSample {
  readonly horizontal: number;
  readonly vertical: number;
  readonly at: number;
}

const decisive = ({ horizontal, vertical }: WheelSample) => {
  const lead = Math.max(Math.abs(horizontal), Math.abs(vertical));
  const trail = Math.min(Math.abs(horizontal), Math.abs(vertical));

  return lead >= WHEEL_SWITCH_MIN_PX && lead > trail * WHEEL_SWITCH_RATIO;
};

export class WheelAxisLatch {
  #axis: WheelAxis = "y";
  #lastAt = Number.NEGATIVE_INFINITY;

  axisFor = (sample: WheelSample) => {
    if (sample.at - this.#lastAt > WHEEL_GESTURE_GAP_MS || decisive(sample)) {
      this.#axis = Math.abs(sample.horizontal) > Math.abs(sample.vertical) ? "x" : "y";
    }

    this.#lastAt = sample.at;

    return this.#axis;
  };
}

interface Glide {
  readonly total: number;
  readonly applied: number;
  readonly startedAt: number;
}

const easeOut = (progress: number) => 1 - (1 - progress) ** 3;

export class TimelinePanner {
  readonly #apply: (deltaPx: number) => void;
  #pending = 0;
  #glide: Glide | null = null;
  #frame: number | undefined;

  constructor(apply: (deltaPx: number) => void) {
    this.#apply = apply;
  }

  nudge = (deltaPx: number) => {
    this.#pending += deltaPx;
    this.#schedule();
  };

  glide = (deltaPx: number) => {
    const left = this.#glide === null ? 0 : this.#glide.total - this.#glide.applied;

    this.#glide = { total: left + deltaPx, applied: 0, startedAt: performance.now() };
    this.#schedule();
  };

  stop = () => {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);

    this.#frame = undefined;
    this.#pending = 0;
    this.#glide = null;
  };

  #schedule() {
    if (this.#frame !== undefined) return;

    this.#frame = requestAnimationFrame(this.#flush);
  }

  #advance(now: number) {
    const glide = this.#glide;

    if (glide === null) return 0;

    const progress = Math.min(1, Math.max(0, (now - glide.startedAt) / TIMELINE_GLIDE_MS));
    const target = glide.total * easeOut(progress);

    this.#glide = progress >= 1 ? null : { ...glide, applied: target };

    return target - glide.applied;
  }

  #flush = (now: number) => {
    this.#frame = undefined;

    const delta = this.#pending + this.#advance(now);

    this.#pending = 0;
    if (delta !== 0) this.#apply(delta);
    if (this.#glide !== null) this.#schedule();
  };
}
