import type { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import type { FollowMotion } from "./props";
import { recordedScrollTo } from "@reintersect/virtual-svelte";
import { on } from "svelte/events";
import { FollowGlide } from "./followGlide";

export const END_FOLLOW_REENGAGE_PX = 80;
const GESTURE_WINDOW_MS = 700;
export const RETURN_QUIET_MS = 150;
const GESTURES = ["wheel", "touchstart", "touchmove", "pointerdown", "keydown"] as const;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export interface EndFollowOptions {
  getScrollElement: () => HTMLElement | null;
  getListElement: () => HTMLElement | null;
  ledger: () => ScrollWriteLedger;
  enabled: () => boolean;
  contentSize?: () => number;
  engageAway?: () => boolean;
  motion?: () => FollowMotion;
  schedule?: (step: () => void) => void;
  now?: () => number;
}

/**
 * Chat-shaped surfaces grow inside their newest row rather than by appending one, and that row is
 * routinely taller than the viewport. Virtual-core compensates a growing item only partially once
 * the item spans the fold, so a streamed code block or tool card leaves the reader behind.
 *
 * Distance is the wrong signal for whether to follow, and the right signal for when to stop. This
 * tracks position instead: while the reader sits at the end the surface re-pins through every size
 * change however large, and the moment they scroll away it stops until they come back.
 */
export class EndFollow {
  #away = false;
  #engaged = false;
  #gestureUntil = 0;
  #steerUntil = 0;
  #returnUntil = 0;
  #offset = 0;
  #recordedOffset: number | null = null;
  #scroller: HTMLElement | null = null;
  #contentSize = 0;
  #pinnedContentSize = 0;
  #contentPinQueued = false;
  #pinGrowth: ((growth: number) => void) | null = null;
  readonly #now: () => number;

  constructor(options: EndFollowOptions) {
    this.#now = options.now ?? (() => performance.now());
    const glide = new FollowGlide({
      ledger: options.ledger,
      allowed: () => !this.#away && options.enabled(),
      target: (element) => Math.max(element.scrollTop, element.scrollHeight - element.clientHeight),
      schedule: options.schedule,
      now: options.now,
    });

    $effect(() => {
      const scroller = options.getScrollElement();
      const list = options.getListElement();
      if (scroller === null || list === null || !options.enabled()) {
        this.#engaged = false;
        return;
      }

      if (scroller !== this.#scroller) {
        this.#scroller = scroller;
        this.#away = false;
        this.#gestureUntil = 0;
        this.#steerUntil = 0;
        this.#returnUntil = 0;
        this.#recordedOffset = null;
      }
      this.#offset = scroller.scrollTop;

      if (!this.#engaged) {
        this.#engaged = true;
        if (options.engageAway?.() === true) this.#away = true;
      }

      /**
       * Growth moves the reader away from the end just as surely as a gesture does, and a damped
       * catch-up leaves the surface short of the end for as long as it runs. Only a gesture that
       * carries the reader back up the transcript may release the pin, and only a scroll the ledger
       * attributes to the reader may re-engage it.
       */
      const measure = (now: number) => {
        const recorded = this.#recordedOffset;
        if (recorded !== null) {
          this.#recordedOffset = null;
          this.#offset = recorded;
          return;
        }

        const offset = scroller.scrollTop;
        const rose = offset < this.#offset - 0.5;
        const remaining = scroller.scrollHeight - offset - scroller.clientHeight;
        this.#offset = offset;
        if (now < this.#steerUntil) this.#steerUntil = now + GESTURE_WINDOW_MS;

        if (rose && now < this.#gestureUntil && remaining >= 1) {
          this.#away = true;
          return;
        }
        if (remaining <= END_FOLLOW_REENGAGE_PX) this.#away = false;
      };
      const damped = () =>
        options.motion?.() === "damped" &&
        this.#now() >= this.#gestureUntil &&
        globalThis.matchMedia?.(REDUCED_MOTION).matches !== true;
      const pin = (growth = 0) => {
        if (this.#away || this.#now() < this.#steerUntil) return;

        const target = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const distance = target - scroller.scrollTop;
        if (Math.abs(distance) < 1) return;

        const catchingUp = distance > growth + 1;
        if (catchingUp && damped() && distance <= scroller.clientHeight / 2) {
          glide.start(scroller);
          return;
        }

        glide.stop();
        recordedScrollTo({ ledger: options.ledger(), element: scroller, target });
      };
      this.#pinGrowth = pin;

      const observer = new ResizeObserver(() => pin());
      observer.observe(list);
      observer.observe(scroller);
      const offLedger = options.ledger().subscribe((kind, offset) => {
        this.#recordedOffset = kind === "programmatic" ? offset : null;
      });
      const offScroll = on(scroller, "scroll", () => measure(this.#now()), { passive: true });
      const offGestures = GESTURES.map((kind) =>
        on(
          scroller,
          kind,
          (event) => {
            const now = this.#now();
            if (kind === "wheel" && now < this.#returnUntil) {
              event.preventDefault();
              this.#returnUntil = now + RETURN_QUIET_MS;
              return;
            }
            if (kind !== "touchmove") this.#returnUntil = 0;
            if (kind !== "keydown") this.#steerUntil = now + GESTURE_WINDOW_MS;
            this.#gestureUntil = now + GESTURE_WINDOW_MS;
            glide.stop();
          },
          { passive: kind !== "keydown" && kind !== "wheel" },
        ),
      );

      return () => {
        this.#pinGrowth = null;
        glide.stop();
        observer.disconnect();
        offLedger();
        offScroll();
        for (const off of offGestures) off();
      };
    });

    $effect(() => {
      const size = options.contentSize?.();
      if (size === undefined) return;

      this.#contentSize = size;
      if (this.#contentPinQueued) return;

      this.#contentPinQueued = true;
      queueMicrotask(() => {
        this.#contentPinQueued = false;
        const growth = this.#contentSize - this.#pinnedContentSize;
        this.#pinnedContentSize = this.#contentSize;
        this.#pinGrowth?.(growth);
      });
    });
  }

  holdEnd() {
    this.#away = false;
    this.#steerUntil = 0;
    this.#returnUntil = this.#now() + RETURN_QUIET_MS;
  }
}
