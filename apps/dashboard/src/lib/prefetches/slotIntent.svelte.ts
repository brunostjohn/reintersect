import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";
import { intentLeases, PREFETCH_INTENT_REST_MS } from "./usePrefetchIntent.svelte";

interface PendingIntent {
  readonly key: string;
  readonly timer: ReturnType<typeof setTimeout>;
}

export class SlotIntent<T> {
  readonly #keyOf: (target: T) => string;
  #target = $state.raw<T | null>(null);
  #pending: PendingIntent | undefined;
  #release: (() => void) | undefined;

  constructor(keyOf: (target: T) => string) {
    this.#keyOf = keyOf;
  }

  get target() {
    return this.#target;
  }

  #cancel = (key?: string) => {
    if (this.#pending === undefined) return;
    if (key !== undefined && this.#pending.key !== key) return;

    clearTimeout(this.#pending.timer);
    this.#pending = undefined;
  };

  #revoke = () => {
    this.#release = undefined;
    this.#cancel();
    this.#target = null;
  };

  #land = (target: T) => {
    this.#cancel();
    if (this.#target !== null && this.#keyOf(this.#target) === this.#keyOf(target)) return;

    this.#release?.();
    this.#release = intentLeases.claim(this.#revoke);
    this.#target = target;
  };

  #rest = (target: T) => {
    const key = this.#keyOf(target);
    if (this.#pending?.key === key) clearTimeout(this.#pending.timer);
    else this.#cancel();

    this.#pending = { key, timer: setTimeout(() => this.#land(target), PREFETCH_INTENT_REST_MS) };
  };

  attach =
    (target: T): Attachment<HTMLElement> =>
    (element) => {
      const key = this.#keyOf(target);
      const controller = new AbortController();
      const options = { signal: controller.signal };

      on(
        element,
        "pointermove",
        (event) => {
          if (event.pointerType === "touch") return;
          if (event.movementX === 0 && event.movementY === 0) return;

          this.#rest(target);
        },
        options,
      );
      on(element, "pointerleave", () => this.#cancel(key), options);
      on(
        element,
        "pointerdown",
        (event) => {
          if (event.isPrimary && event.button === 0) this.#land(target);
        },
        options,
      );
      on(element, "focusin", () => this.#land(target), options);

      return () => {
        controller.abort();
        this.#cancel(key);
      };
    };
}

export const createRouteIntent = () => new SlotIntent<string>((href) => href);
