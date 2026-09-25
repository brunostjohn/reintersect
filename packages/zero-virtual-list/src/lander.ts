import type { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { recordedScrollTo } from "@reintersect/virtual-svelte";

export const LANDER_TOLERANCE_PX = 1;
export const LANDER_MAX_WRITES = 16;
export const LANDER_MAX_FRAMES = 600;
export const LANDER_STABLE_FRAMES = 120;
export const LANDER_MOTION_MS = 280;

const PREEMPT_GESTURES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export type LandingOutcome = "landed" | "capped" | "preempted" | "cancelled";

export interface LandingRequest {
  target: () => number | null;
  smooth?: boolean;
  shouldPreempt?: (event: Event) => boolean;
  onStable?: ((stableFrames: number) => void) | undefined;
  onDone?: ((outcome: LandingOutcome) => void) | undefined;
}

export interface LanderOptions {
  getScrollElement: () => HTMLElement | null;
  ledger: ScrollWriteLedger;
  schedule?: (step: () => void) => void;
  now?: () => number;
}

interface ActiveLanding {
  request: LandingRequest;
  writes: number;
  frames: number;
  stableFrames: number;
  lastTarget: number | null;
  motionStart: number | null;
  motionFrom: number | null;
}

export class Lander {
  readonly #options: LanderOptions;
  #active: ActiveLanding | null = null;
  #detachGestures: (() => void) | null = null;

  constructor(options: LanderOptions) {
    this.#options = options;
  }

  get active() {
    return this.#active !== null;
  }

  land(request: LandingRequest) {
    this.#finish("cancelled");
    this.#active = {
      request,
      writes: 0,
      frames: 0,
      stableFrames: 0,
      lastTarget: null,
      motionStart: null,
      motionFrom: null,
    };
    this.#attachGestures();
    this.#step();
  }

  cancel() {
    this.#finish("cancelled");
  }

  #attachGestures() {
    if (this.#detachGestures !== null) return;

    const element = this.#options.getScrollElement();
    if (element === null) return;

    const preempt = (event: Event) => {
      if (this.#active?.request.shouldPreempt?.(event) === false) return;

      this.#finish("preempted");
    };

    for (const gesture of PREEMPT_GESTURES) {
      element.addEventListener(gesture, preempt, { passive: true });
    }
    this.#detachGestures = () => {
      for (const gesture of PREEMPT_GESTURES) element.removeEventListener(gesture, preempt);
    };
  }

  #step() {
    const active = this.#active;
    if (active === null) return;

    this.#attachGestures();
    const element = this.#options.getScrollElement();
    const target = active.request.target();
    if (element === null || target === null) {
      active.stableFrames = 0;
      active.lastTarget = null;
      this.#advance(active);
      return;
    }

    const clamped = Math.max(0, Math.min(target, element.scrollHeight - element.clientHeight));
    const atTarget = Math.abs(element.scrollTop - clamped) <= LANDER_TOLERANCE_PX;
    const reachable = clamped === target;
    if (atTarget && reachable && active.lastTarget === target) {
      active.stableFrames += 1;
      active.request.onStable?.(active.stableFrames);
      if (active.stableFrames >= LANDER_STABLE_FRAMES) {
        this.#finish("landed");
        return;
      }

      this.#advance(active);
      return;
    }

    active.lastTarget = target;
    active.stableFrames = atTarget && reachable ? 1 : 0;
    if (!atTarget) {
      if (active.writes >= LANDER_MAX_WRITES) {
        this.#finish("capped");
        return;
      }

      this.#write({ active, element, target: clamped });
    }

    this.#advance(active);
  }

  #write({
    active,
    element,
    target,
  }: {
    active: ActiveLanding;
    element: HTMLElement;
    target: number;
  }) {
    const now = this.#options.now?.() ?? performance.now();
    active.motionStart ??= now;
    active.motionFrom ??= element.scrollTop;
    const progress = Math.min(1, Math.max(0, (now - active.motionStart) / LANDER_MOTION_MS));
    const moving = active.request.smooth === true && progress < 1;
    const eased = 1 - (1 - progress) ** 3;
    if (!moving) active.writes += 1;

    recordedScrollTo({
      ledger: this.#options.ledger,
      element,
      target: moving ? active.motionFrom + (target - active.motionFrom) * eased : target,
    });
  }

  #advance(active: ActiveLanding) {
    active.frames += 1;
    if (active.frames >= LANDER_MAX_FRAMES) {
      this.#finish("capped");
      return;
    }

    const schedule =
      this.#options.schedule ?? ((step: () => void) => requestAnimationFrame(() => step()));
    schedule(() => {
      if (this.#active === active) this.#step();
    });
  }

  #finish(outcome: LandingOutcome) {
    const active = this.#active;
    if (active === null) return;

    this.#active = null;
    this.#detachGestures?.();
    this.#detachGestures = null;
    active.request.onDone?.(outcome);
  }
}
