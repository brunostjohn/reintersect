import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export class ChatImportState {
  #enabled = $state.raw<() => boolean>(() => false);

  readonly #currentQuery = useZeroQuery(() =>
    this.#enabled() ? queries.chatImports.current({}) : undefined,
  );

  #peopleWanted = $state(false);

  readonly #settled = $derived(
    this.#currentQuery.complete || this.#currentQuery.error !== undefined,
  );
  readonly #current = $derived(this.#currentQuery.current ?? (this.#settled ? null : undefined));
  readonly #importId = $derived(this.#current?.id);
  readonly #peopleQuery = useZeroQuery(() =>
    this.#peopleWanted && this.#importId
      ? queries.chatImports.people({ importId: this.#importId })
      : undefined,
  );
  readonly #groups = $derived(this.#current?.groups ?? []);
  readonly #channels = $derived(this.#current?.channels ?? []);
  readonly #exportParts = $derived(this.#current?.exportParts ?? []);
  readonly #people = $derived(this.#peopleQuery.current ?? []);
  readonly #peopleLoading = $derived(this.#peopleWanted && this.#peopleQuery.loading);
  readonly #peopleLoaded = $derived(this.#peopleWanted && !this.#peopleQuery.loading);
  readonly #loading = $derived(this.#current === undefined);
  readonly #error = $derived(this.#currentQuery.error ?? this.#peopleQuery.error);

  get current() {
    return this.#current;
  }

  get groups() {
    return this.#groups;
  }

  get channels() {
    return this.#channels;
  }

  get exportParts() {
    return this.#exportParts;
  }

  get people() {
    return this.#people;
  }

  get peopleLoading() {
    return this.#peopleLoading;
  }

  get peopleLoaded() {
    return this.#peopleLoaded;
  }

  get loading() {
    return this.#loading;
  }

  get error() {
    return this.#error;
  }

  constructor(enabled: () => boolean) {
    this.#enabled = enabled;
  }

  wantPeople = () => {
    this.#peopleWanted = true;
  };

  refetch = () => {
    this.#currentQuery.refetch();
    this.#peopleQuery.refetch();
  };
}

export const useChatImport = (enabled: () => boolean = () => true) => new ChatImportState(enabled);
