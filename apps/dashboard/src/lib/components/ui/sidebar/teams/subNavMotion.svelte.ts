import { flushSync, untrack } from "svelte";
import {
  easedProgress,
  type FollowerShift,
  playSubNavMotion,
  prefersReducedSubNavMotion,
  rebaseFollowers,
  SUB_NAV_EASE,
  SUB_NAV_FADE_MS,
  SUB_NAV_MOTION_MS,
  shiftFollowers,
  stopFollowers,
  subNavFollowers,
} from "./subNavFollowers";

type Openness = 0 | 1;

const SLIDE_PX = 4;

interface Reveal {
  readonly outer: Animation | undefined;
  readonly inner: Animation;
  readonly from: number;
  readonly to: Openness;
  readonly followers: ReadonlyArray<Element>;
}

interface RevealStart {
  readonly from: number;
  readonly to: Openness;
  readonly shift: FollowerShift;
}

interface SubNavMotionOptions {
  readonly open: () => boolean;
  readonly shownAtMount: boolean;
  readonly animate: () => boolean;
  readonly row: () => HTMLElement | null;
}

class SubNavMotion {
  #shown = $state(false);
  #mounted = $state(false);
  #outer: HTMLElement | null = null;
  #inner: HTMLElement | null = null;
  #height = 0;
  #awaitingSize = false;
  #reveal: Reveal | null = null;
  readonly #animate: () => boolean;
  readonly #row: () => HTMLElement | null;

  constructor({ open, shownAtMount, animate, row }: SubNavMotionOptions) {
    this.#shown = shownAtMount;
    this.#mounted = shownAtMount;
    this.#animate = animate;
    this.#row = row;

    $effect(() => {
      const next = open();

      untrack(() => (next ? this.#open() : this.#close()));
    });
  }

  get shown() {
    return this.#shown;
  }

  get mounted() {
    return this.#mounted;
  }

  outer = (node: HTMLElement) => {
    const observer = new ResizeObserver(this.#measure);

    this.#outer = node;
    observer.observe(node);

    return () => {
      observer.disconnect();
      this.#stop();
      this.#outer = null;
    };
  };

  inner = (node: HTMLElement) => {
    this.#inner = node;

    return () => {
      this.#inner = null;
    };
  };

  #open() {
    const reveal = this.#reveal;

    if (reveal !== null) {
      if (reveal.to === 0) this.#retarget(reveal, 1);
      return;
    }
    if (this.#shown) return;

    this.#mounted = true;
    this.#shown = true;
    this.#awaitingSize = this.#animate();
  }

  #close() {
    const reveal = this.#reveal;
    const unpainted = this.#awaitingSize;

    this.#awaitingSize = false;

    if (reveal !== null) {
      if (reveal.to === 1) this.#retarget(reveal, 0);
      return;
    }
    if (!this.#shown) return;
    if (unpainted || !this.#animate()) {
      this.#shown = false;
      return;
    }
    if (!this.#start({ from: 1, to: 0, shift: { from: 0, to: -this.#height } })) {
      this.#shown = false;
    }
  }

  #measure = (entries: ResizeObserverEntry[]) => {
    const size = entries.at(-1)?.borderBoxSize?.[0]?.blockSize ?? 0;

    if (size > 0) this.#height = size;
    if (!this.#awaitingSize || size === 0) return;

    this.#awaitingSize = false;
    this.#start({ from: 0, to: 1, shift: { from: -size, to: 0 } });
  };

  #outerFrame(openness: number): Keyframe {
    return { transform: `translateY(${-this.#height * (1 - openness)}px)` };
  }

  #innerFrame(openness: number, reduced: boolean): Keyframe {
    if (reduced) return { opacity: openness };

    return {
      transform: `translateY(${(this.#height - SLIDE_PX) * (1 - openness)}px)`,
      opacity: openness,
    };
  }

  #start({ from, to, shift }: RevealStart) {
    const outer = this.#outer;
    const inner = this.#inner;
    const row = this.#row();

    if (outer === null || inner === null || row === null || this.#height === 0) return false;

    const reduced = prefersReducedSubNavMotion();
    const timing: KeyframeAnimationOptions = {
      duration: reduced ? SUB_NAV_FADE_MS : SUB_NAV_MOTION_MS,
      easing: SUB_NAV_EASE,
      fill: "forwards",
    };
    const innerMotion = playSubNavMotion({
      element: inner,
      keyframes: [this.#innerFrame(from, reduced), this.#innerFrame(to, reduced)],
      timing,
    });

    if (innerMotion === undefined) return false;

    const outerMotion = reduced
      ? undefined
      : playSubNavMotion({
          element: outer,
          keyframes: [this.#outerFrame(from), this.#outerFrame(to)],
          timing,
        });
    const followers = reduced ? [] : subNavFollowers(row);
    const reveal = { outer: outerMotion, inner: innerMotion, from, to, followers };

    shiftFollowers(followers, shift);
    outer.style.pointerEvents = "none";
    this.#reveal = reveal;
    void innerMotion.finished.then(
      () => this.#finish(reveal),
      () => this.#abandon(reveal),
    );

    return true;
  }

  #retarget(reveal: Reveal, to: Openness) {
    const now = reveal.from + (reveal.to - reveal.from) * easedProgress(reveal.inner);

    reveal.outer?.cancel();
    reveal.inner.cancel();
    this.#reveal = null;

    if (this.#start({ from: now, to, shift: { from: 0, to: this.#height * (to - reveal.to) } })) {
      return;
    }

    stopFollowers(reveal.followers);
    this.#release();
    this.#shown = to === 1;
  }

  #finish(reveal: Reveal) {
    if (this.#reveal !== reveal) return;

    this.#reveal = null;

    if (reveal.to === 0) {
      this.#shown = false;
      flushSync();
      rebaseFollowers(reveal.followers, this.#height);
    }

    reveal.outer?.cancel();
    reveal.inner.cancel();
    this.#release();
  }

  #abandon(reveal: Reveal) {
    if (this.#reveal !== reveal) return;

    this.#reveal = null;
    reveal.outer?.cancel();
    stopFollowers(reveal.followers);
    this.#release();
    this.#shown = reveal.to === 1;
  }

  #release() {
    if (this.#outer !== null) this.#outer.style.pointerEvents = "";
  }

  #stop() {
    const reveal = this.#reveal;

    this.#reveal = null;
    this.#awaitingSize = false;

    if (reveal === null) return;

    reveal.outer?.cancel();
    reveal.inner.cancel();

    if (reveal.to === 0) rebaseFollowers(reveal.followers, this.#height);
    else shiftFollowers(reveal.followers, { from: this.#height, to: 0 });
  }
}

export const useSubNavMotion = (options: SubNavMotionOptions) => new SubNavMotion(options);
