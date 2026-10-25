import type { CallParticipantView, CallViewerKind } from "$lib/components/calls/types";
import { endControl } from "./endControl";

export interface StageEndingOptions {
  readonly participants: readonly CallParticipantView[];
  readonly viewer: CallViewerKind;
  readonly canEnd: boolean;
  readonly live: boolean;
  readonly onEnd: () => unknown;
}

export class StageEnding {
  readonly #options: () => StageEndingOptions;
  #pending = $state(false);
  #dialogOpen = $state(false);
  readonly #control = $derived.by(() => {
    const { participants, viewer, canEnd, live } = this.#options();

    return endControl({ participants, viewer, canEnd, live, pending: this.#pending });
  });

  constructor(options: () => StageEndingOptions) {
    this.#options = options;
  }

  get control() {
    return this.#control;
  }

  get pending() {
    return this.#pending;
  }

  get dialogOpen() {
    return this.#dialogOpen && this.#options().live;
  }

  set dialogOpen(open: boolean) {
    this.#dialogOpen = open;
  }

  request = () => {
    if (this.#control.alone) void this.confirm();
    else this.#dialogOpen = true;
  };

  confirm = async () => {
    this.#pending = true;

    try {
      await this.#options().onEnd();
    } finally {
      this.#pending = false;
    }

    if (!this.#options().live) this.#dialogOpen = false;
  };
}
