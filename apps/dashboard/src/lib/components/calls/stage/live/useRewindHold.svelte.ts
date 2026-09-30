import { longPress } from "$lib/components/calls/panel/longPress";
import { KeyHold } from "./keyHold.svelte";

export interface RewindHoldOptions {
  readonly enabled: () => boolean;
  readonly onOpen: () => void;
}

class RewindHold {
  readonly #options: RewindHoldOptions;
  readonly #keys: KeyHold;
  #pressed = $state(false);

  readonly attachment = longPress(
    () => {
      if (!this.#keys.held) this.#open();

      this.#pressed = true;
    },
    () => {
      this.#pressed = false;
    },
  );

  constructor(options: RewindHoldOptions) {
    this.#options = options;
    this.#keys = new KeyHold({
      key: "r",
      enabled: options.enabled,
      onHold: () => {
        if (!this.#pressed) this.#open();
      },
    });
  }

  get held() {
    return this.#options.enabled() && (this.#keys.held || this.#pressed);
  }

  #open() {
    if (this.#options.enabled()) this.#options.onOpen();
  }
}

export const useRewindHold = (options: RewindHoldOptions) => new RewindHold(options);
