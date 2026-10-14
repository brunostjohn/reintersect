import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";
import { useRowInteractive } from "$lib/hooks";

class VideoMediaArming {
  #element = $state<HTMLElement | null>(null);
  #engaged = $state(false);
  readonly #interactive = useRowInteractive(() => this.#element);
  readonly #armed = $derived(this.#engaged || this.#interactive.ready);

  get armed() {
    return this.#armed;
  }

  attach: Attachment<HTMLElement> = (element) => {
    const engage = () => {
      this.#engaged = true;
    };
    const stops = [
      on(element, "pointerenter", engage),
      on(element, "pointerdown", engage),
      on(element, "focusin", engage),
    ];

    this.#element = element;

    return () => {
      for (const stop of stops) stop();
      this.#element = null;
    };
  };
}

export const useVideoMediaArming = () => new VideoMediaArming();
