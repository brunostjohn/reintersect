import type { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import type { FollowMotion } from "./props";
import { recordedScrollTo } from "@reintersect/virtual-svelte";
import { on } from "svelte/events";
import { EndGlide } from "./endGlide";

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
  #returnUntil = 0;
  #offset = 0;
  #recordedOffset: number | null = null;
  #scroller: HTMLElement | null = null;
  readonly #now: () => number;

  constructor(options: EndFollowOptions) {
    this.#now = options.now ?? (() => performance.now());
    const glide = new EndGlide({
      ledger: options.ledger,
      allowed: () => !this.#away && options.enabled(),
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
        this.#returnUntil = 0;
        this.#recordedOffset = null;
      }
      this.#offset = scroller.scrollTop;

      const atEnd = () =>
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <=
        END_FOLLOW_REENGAGE_PX;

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
        this.#offset = offset;

        if (atEnd()) {
          this.#away = false;
          return;
        }
        if (rose && now < this.#gestureUntil) this.#away = true;
      };
      const damped = () =>
        options.motion?.() === "damped" &&
        this.#now() >= this.#gestureUntil &&
        globalThis.matchMedia?.(REDUCED_MOTION).matches !== true;
      const pin = () => {
        if (this.#away) return;

        const target = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const distance = target - scroller.scrollTop;
        if (Math.abs(distance) < 1) return;

        if (damped() && distance <= scroller.clientHeight / 2) {
          glide.start(scroller);
          return;
        }

        glide.stop();
        recordedScrollTo({ ledger: options.ledger(), element: scroller, target });
      };

      const observer = new ResizeObserver(pin);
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
            this.#gestureUntil = now + GESTURE_WINDOW_MS;
            glide.stop();
          },
          { passive: kind !== "keydown" && kind !== "wheel" },
        ),
      );

      return () => {
        glide.stop();
        observer.disconnect();
        offLedger();
        offScroll();
        for (const off of offGestures) off();
      };
    });
  }

  holdEnd() {
    this.#away = false;
    this.#returnUntil = this.#now() + RETURN_QUIET_MS;
  }
}
