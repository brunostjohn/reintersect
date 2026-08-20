import { watch } from "runed";
import { setContext, getContext } from "svelte";
import { browser } from "$app/environment";

const SCROLL_CONTEXT_KEY = Symbol("scroll-context");
const BOTTOM_THRESHOLD_PX = 50;

interface ScrollContextOptions {
  stickToBottom?: boolean;
  awayFromBottomViewports?: number;
}

class ScrollContext {
  #element: HTMLElement | null = $state(null);
  #isAtBottom = $state(true);
  #isAwayFromBottom = $state(false);
  #userHasScrolled = false;
  #stickToBottom: boolean;
  #awayFromBottomViewports: number;
  #resizeObserver: ResizeObserver | null = null;
  #mutationObserver: MutationObserver | null = null;

  isAtBottom = $derived(this.#isAtBottom);
  isAwayFromBottom = $derived(this.#isAwayFromBottom);

  constructor({ stickToBottom = false, awayFromBottomViewports = 0 }: ScrollContextOptions = {}) {
    this.#stickToBottom = stickToBottom;
    this.#awayFromBottomViewports = awayFromBottomViewports;

    // Only set up watchers in browser environment
    if (browser) {
      watch(
        () => this.#element,
        () => {
          if (this.#element) {
            this.#setupScrollListener();
            return () => this.#cleanup();
          }
        },
      );
    }
  }

  setElement(element: HTMLElement | null) {
    if (browser) {
      this.#element = element;
    }
  }

  scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    if (!(browser && this.#element)) return;

    this.#userHasScrolled = false;
    this.#element.scrollTo({
      top: this.#element.scrollHeight,
      behavior,
    });
  };

  #measure = () => {
    if (!this.#element) return this.#isAtBottom;

    const { scrollTop, scrollHeight, clientHeight } = this.#element;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const isAtBottom = distanceFromBottom <= BOTTOM_THRESHOLD_PX;

    this.#isAtBottom = isAtBottom;
    this.#isAwayFromBottom =
      distanceFromBottom >
      Math.max(BOTTOM_THRESHOLD_PX, clientHeight * this.#awayFromBottomViewports);

    return isAtBottom;
  };

  #handleScroll = () => {
    if (!this.#element) return;

    this.#userHasScrolled = !this.#measure();
  };

  #pinIfFollowing = () => {
    const shouldPin = this.#isAtBottom && !this.#userHasScrolled;

    this.#measure();

    if (shouldPin) this.scrollToBottom("instant");
  };

  #setupScrollListener() {
    if (!this.#element) return;

    this.#element.addEventListener("scroll", this.#handleScroll, {
      passive: true,
    });

    this.#measure();

    if (!this.#stickToBottom) return;

    this.#resizeObserver = new ResizeObserver(() => {
      this.#pinIfFollowing();
    });
    this.#resizeObserver.observe(this.#element);

    this.#mutationObserver = new MutationObserver(() => {
      requestAnimationFrame(this.#pinIfFollowing);
    });
    this.#mutationObserver.observe(this.#element, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    requestAnimationFrame(() => {
      this.scrollToBottom("instant");
    });
  }

  #cleanup() {
    this.#resizeObserver?.disconnect();
    this.#mutationObserver?.disconnect();
    this.#resizeObserver = null;
    this.#mutationObserver = null;

    if (this.#element) {
      this.#element.removeEventListener("scroll", this.#handleScroll);
    }
  }
}

export function setScrollContext(options: ScrollContextOptions = {}) {
  const context = new ScrollContext(options);
  setContext(SCROLL_CONTEXT_KEY, context);
  return context;
}

export function getScrollContext(): ScrollContext {
  const context = getContext<ScrollContext>(SCROLL_CONTEXT_KEY);
  if (!context) {
    throw new Error(
      "ScrollContext not found. Make sure to call setScrollContext() in a parent component.",
    );
  }
  return context;
}
