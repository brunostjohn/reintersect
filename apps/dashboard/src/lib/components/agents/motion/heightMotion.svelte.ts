import { flushSync, untrack } from "svelte";
import { DISCLOSURE_MS, EASE_OUT_STRONG, REDUCED_FADE_MS } from "./easing";

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

interface PlayOptions {
  node: HTMLElement;
  keyframes: Keyframe[];
  timing: KeyframeAnimationOptions;
}

const play = ({ node, keyframes, timing }: PlayOptions) => {
  const animation: Animation | undefined = node.animate(keyframes, timing);

  return typeof animation?.cancel === "function" ? animation : undefined;
};

class HeightMotion {
  #node = $state<HTMLElement | null>(null);
  #closing = $state(false);
  #wasOpen = false;
  #started = false;
  #running: Animation[] = [];
  readonly #present;

  constructor(getOpen: () => boolean) {
    const open = $derived(getOpen());

    this.#present = $derived(open || this.#closing);

    $effect.pre(() => {
      const isOpen = open;

      untrack(() => {
        if (isOpen) this.#closing = false;
        else if (this.#wasOpen) this.#closing = true;

        this.#wasOpen = isOpen;
      });
    });

    $effect(() => {
      const isOpen = open;
      const node = this.#node;

      untrack(() => {
        if (node === null) this.#release();
        else if (this.#started) this.#move(node, isOpen);

        this.#started = node !== null;
      });
    });
  }

  attach = (node: HTMLElement) => {
    this.#node = node;

    return () => {
      this.#node = null;
    };
  };

  get present() {
    return this.#present;
  }

  #release() {
    for (const animation of this.#running) animation.cancel();
    this.#running = [];
    this.#closing = false;
  }

  #settle() {
    this.#closing = false;
    flushSync();

    for (const animation of this.#running) animation.cancel();
    this.#running = [];
  }

  #move(node: HTMLElement, opening: boolean) {
    const interrupted = this.#running.length > 0;
    const fromHeight = interrupted || !opening ? node.getBoundingClientRect().height : 0;
    const fromOpacity = interrupted ? Number(getComputedStyle(node).opacity) : Number(!opening);

    for (const animation of this.#running) animation.cancel();
    this.#running = [];

    if (typeof node.animate !== "function") {
      this.#closing = false;

      return;
    }

    const reduced = prefersReducedMotion();
    const fill = opening ? "none" : "forwards";
    const fade = play({
      node,
      keyframes: [{ opacity: fromOpacity }, { opacity: Number(opening) }],
      timing: {
        duration: reduced ? REDUCED_FADE_MS : DISCLOSURE_MS,
        easing: EASE_OUT_STRONG,
        fill,
      },
    });
    const lead = reduced
      ? fade
      : play({
          node,
          keyframes: [
            { height: `${fromHeight}px` },
            { height: `${opening ? node.scrollHeight : 0}px` },
          ],
          timing: { duration: DISCLOSURE_MS, easing: EASE_OUT_STRONG, fill },
        });

    if (fade === undefined || lead === undefined) {
      fade?.cancel();
      lead?.cancel();
      this.#closing = false;

      return;
    }

    this.#running = lead === fade ? [fade] : [lead, fade];
    lead.onfinish = () => {
      if (opening) this.#running = [];
      else this.#settle();
    };
  }
}

export const useHeightMotion = (getOpen: () => boolean) => new HeightMotion(getOpen);
