import type { CallRoomEvent } from "$lib/components/calls/types";

export interface ReconnectClockOptions {
  readonly now: () => number;
  readonly onEvent?: (event: CallRoomEvent) => void;
}

export class ReconnectClock {
  readonly #options: ReconnectClockOptions;
  #startedAt: number | null = null;

  constructor(options: ReconnectClockOptions) {
    this.#options = options;
  }

  start() {
    this.#startedAt = this.#options.now();
  }

  finish(outcome: "reconnected" | "failed") {
    const startedAt = this.#startedAt;

    this.#startedAt = null;

    if (startedAt === null) return;

    this.#options.onEvent?.({
      type: "reconnectFinished",
      outcome,
      durationMs: this.#options.now() - startedAt,
    });
  }
}
