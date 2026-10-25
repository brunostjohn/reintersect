import { CHAT_TYPING_SLOT_PX } from "$lib/components/circleChat/chat/ChatTypingSlot.svelte";
import { chatFadeMaskStyle } from "$lib/components/circleChat/chat/chatScroller.svelte";

const FADE_BAND_PX = 40;

const HEADER_END_PAD_PX = 8;

interface PaneScrollGeometryOptions {
  readonly scrollElement: () => HTMLElement | null;
  readonly contentElement: () => HTMLElement | null;
  readonly invocationsHeight: () => number;
  readonly stagedHeight: () => number;
}

class PaneScrollGeometry {
  readonly #scrollElement: () => HTMLElement | null;
  readonly #invocationsHeight: () => number;
  readonly #stagedHeight: () => number;
  #listWidth = $state(0);
  #gutter = $state(0);
  #fadeReach = $state(0);
  readonly #fadeMask = $derived(chatFadeMaskStyle(this.#fadeReach));
  readonly #laneWidth = $derived(Math.max(this.#gutter, HEADER_END_PAD_PX));

  constructor({
    scrollElement,
    contentElement,
    invocationsHeight,
    stagedHeight,
  }: PaneScrollGeometryOptions) {
    this.#scrollElement = scrollElement;
    this.#invocationsHeight = invocationsHeight;
    this.#stagedHeight = stagedHeight;

    $effect(() => {
      const element = scrollElement();
      const content = contentElement();
      if (element === null) return;

      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target !== element) continue;

          this.#listWidth = entry.contentRect.width;
          this.#gutter = Math.max(0, element.offsetWidth - element.clientWidth);
        }

        this.syncFade();
      });
      observer.observe(element);
      if (content !== null) observer.observe(content);
      return () => observer.disconnect();
    });
  }

  syncFade = () => {
    const element = this.#scrollElement();
    if (element === null) return;

    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    this.#fadeReach = Math.min(FADE_BAND_PX, Math.max(0, Math.round(distance)));
  };

  get listWidth() {
    return this.#listWidth;
  }

  get gutter() {
    return this.#gutter;
  }

  get fadeMask() {
    return this.#fadeMask;
  }

  get laneWidth() {
    return this.#laneWidth;
  }

  get endInset() {
    return CHAT_TYPING_SLOT_PX + this.#invocationsHeight() + this.#stagedHeight();
  }
}

export const usePaneScrollGeometry = (options: PaneScrollGeometryOptions) =>
  new PaneScrollGeometry(options);
