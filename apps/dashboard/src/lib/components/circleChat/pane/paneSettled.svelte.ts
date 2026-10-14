import { useListSettling } from "@reintersect/zero-virtual-list";
import { getContext, setContext, untrack } from "svelte";
import { whenIdle } from "$lib/whenIdle";

const PANE_OPENING_KEY = Symbol("circle-pane-opening");

const SETTLED_IDLE_TIMEOUT_MS = 150;

type PaneOpening = () => boolean;

export const providePaneOpening = (opening: PaneOpening) => setContext(PANE_OPENING_KEY, opening);

export class PaneSettled {
  readonly #animated: boolean;
  #framed = $state(false);
  #settled = $state(false);

  constructor() {
    const opening = getContext<PaneOpening | undefined>(PANE_OPENING_KEY);
    const moving = useListSettling();

    this.#animated = untrack(() => opening?.() ?? false);

    $effect(() => {
      const frame = requestAnimationFrame(() => {
        this.#framed = true;
      });

      return () => cancelAnimationFrame(frame);
    });

    $effect(() => {
      if (this.#settled || opening?.() || moving?.()) return;

      return whenIdle(() => {
        this.#settled = true;
      }, SETTLED_IDLE_TIMEOUT_MS);
    });
  }

  get current() {
    return this.#settled;
  }

  get framed() {
    return this.#framed || this.#settled;
  }

  get sliding() {
    return this.#animated && !this.#settled;
  }
}
