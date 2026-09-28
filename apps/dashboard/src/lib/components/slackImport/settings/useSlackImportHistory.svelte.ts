import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export class SlackImportHistoryState {
  #enabled = $state.raw<() => boolean>(() => false);

  readonly #latestQuery = useZeroQuery(() =>
    this.#enabled() ? queries.slackImports.latest({}) : undefined,
  );
  readonly #historyQuery = useZeroQuery(() =>
    this.#enabled() ? queries.slackImports.history({}) : undefined,
  );

  readonly #settled = $derived(
    (this.#latestQuery.complete && this.#historyQuery.complete) ||
      this.#latestQuery.error !== undefined ||
      this.#historyQuery.error !== undefined,
  );
  readonly #latest = $derived(this.#latestQuery.current ?? null);
  readonly #history = $derived(this.#historyQuery.current ?? []);
  readonly #error = $derived(this.#latestQuery.error ?? this.#historyQuery.error);

  get latest() {
    return this.#latest;
  }

  get history() {
    return this.#history;
  }

  get loading() {
    return !this.#settled && this.#latestQuery.current === undefined;
  }

  get error() {
    return this.#error;
  }

  constructor(enabled: () => boolean) {
    this.#enabled = enabled;
  }
}

export const useSlackImportHistory = (enabled: () => boolean) =>
  new SlackImportHistoryState(enabled);
