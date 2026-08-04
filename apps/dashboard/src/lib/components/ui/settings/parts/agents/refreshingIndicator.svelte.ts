import { useTimeout } from "@reintersect/ui";
import { Duration } from "effect";

const APPEARS_AFTER = Duration.millis(400);

export class RefreshingIndicator {
  #refreshing = $state(false);
  #visible = $state(false);

  readonly #show = useTimeout(() => ({
    time: APPEARS_AFTER,
    execute: () => {
      this.#visible = true;
    },
  }));

  constructor() {
    $effect(() => {
      if (!this.#refreshing) {
        this.#show.stop();
        this.#visible = false;
        return;
      }

      this.#show.start();
    });
  }

  get visible() {
    return this.#visible;
  }

  track(refreshing: boolean) {
    this.#refreshing = refreshing;
  }
}
