import type { Attachment } from "svelte/attachments";
import { getContext, setContext } from "svelte";
import { COLLAPSIBLE_CLOSE_MS } from "./collapsiblePresence.svelte";

export const HEIGHT_PIN_REARM_MS = COLLAPSIBLE_CLOSE_MS * 2;

const HEIGHT_PIN_CONTEXT_KEY = Symbol("agent-height-pin");

export class HeightPin {
  #node: HTMLElement | null = null;
  #released = false;
  #rearmTimer: ReturnType<typeof setTimeout> | undefined;
  #rearmFrame: number | undefined;

  readonly attachment: Attachment<HTMLElement> = (node) => {
    this.#node = node;
    this.#released = false;

    const observer = new ResizeObserver(() => this.#capture());
    observer.observe(node);

    return () => {
      observer.disconnect();
      this.#cancelRearm();
      this.#released = false;
      this.#node = null;
      node.style.minHeight = "";
    };
  };

  release() {
    const node = this.#node;
    if (node === null) return;

    node.style.minHeight = "";
    this.#released = true;
    this.#cancelRearm();
    this.#rearmTimer = setTimeout(() => {
      this.#rearmTimer = undefined;
      this.#rearmFrame = requestAnimationFrame(() => {
        this.#rearmFrame = undefined;
        this.#released = false;
        this.#capture();
      });
    }, HEIGHT_PIN_REARM_MS);
  }

  #capture() {
    const node = this.#node;
    if (node === null || this.#released) return;

    const height = node.offsetHeight;
    const current = Number.parseFloat(node.style.minHeight) || 0;
    if (height > current) node.style.minHeight = `${height}px`;
  }

  #cancelRearm() {
    if (this.#rearmTimer !== undefined) clearTimeout(this.#rearmTimer);
    if (this.#rearmFrame !== undefined) cancelAnimationFrame(this.#rearmFrame);

    this.#rearmTimer = undefined;
    this.#rearmFrame = undefined;
  }
}

export const setHeightPinContext = (pin: HeightPin) => setContext(HEIGHT_PIN_CONTEXT_KEY, pin);

export const getHeightPinContext = () => getContext<HeightPin | undefined>(HEIGHT_PIN_CONTEXT_KEY);
