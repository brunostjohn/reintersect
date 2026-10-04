import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export class ChatImportHistoryState {
  #enabled = $state.raw<() => boolean>(() => false);

  readonly #latestQuery = useZeroQuery(() =>
    this.#enabled() ? queries.chatImports.latest({}) : undefined,
  );
  readonly #historyQuery = useZeroQuery(() =>
    this.#enabled() ? queries.chatImports.history({}) : undefined,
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

  refetch() {
    this.#latestQuery.refetch();
    this.#historyQuery.refetch();
  }

  constructor(enabled: () => boolean) {
    this.#enabled = enabled;
  }
}

export const useChatImportHistory = (enabled: () => boolean) => new ChatImportHistoryState(enabled);
