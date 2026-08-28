import { flushSync } from "svelte";
import { InputSensors } from "./inputSensors.svelte";
import { isIOSWebKit } from "./platform";
import { recordedScrollTo, type ScrollWriteLedger } from "./scrollWriteLedger";

export interface GestureHoldOptions {
  element: () => Element | null;
  ledger: () => ScrollWriteLedger;
  enabled: () => boolean;
  onAbsorb: (delta: number) => void;
}

export class GestureHold {
  #shift = $state(0);
  #holding = false;
  #ios = false;
  readonly #options: GestureHoldOptions;
  readonly #element: Element | null;
  readonly #enabled: boolean;

  constructor(options: GestureHoldOptions) {
    this.#options = options;
    this.#element = $derived.by(options.element);
    this.#enabled = $derived.by(options.enabled);

    $effect(() => {
      const element = this.#element;
      if (element === null || !this.#enabled) return;

      this.#ios = isIOSWebKit();
      const sensors = new InputSensors();
      const detachSensors = sensors.attach(element);
      const unsubscribe = sensors.subscribe((event) => {
        if (event.type === "input" && event.kind === "touch" && this.#ios) {
          this.#holding = true;
          return;
        }

        this.#release(element);
      });
      const uninstallCapture = options.ledger().installCapture((delta) => {
        if (!this.#holding) return false;

        this.absorb(delta);
        return true;
      });

      return () => {
        uninstallCapture();
        unsubscribe();
        detachSensors();
        this.#release(element);
      };
    });
  }

  get shift() {
    return this.#shift;
  }

  get holding() {
    return this.#holding;
  }

  defers(scrolling: boolean) {
    return this.#holding || (this.#ios && scrolling);
  }

  absorb(delta: number) {
    this.#shift += delta;
    this.#options.onAbsorb(delta);
  }

  release() {
    const element = this.#element;
    if (this.#holding || element === null) return;

    this.#release(element);
  }

  #release(element: Element) {
    this.#holding = false;
    const pending = this.#shift;
    if (pending === 0) return;

    this.#shift = 0;
    flushSync();
    recordedScrollTo({
      ledger: this.#options.ledger(),
      element,
      target: element.scrollTop + pending,
    });
  }
}
