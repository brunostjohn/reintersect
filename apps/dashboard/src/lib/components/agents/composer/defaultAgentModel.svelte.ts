import { createQuery } from "@tanstack/svelte-query";
import { LastAgentModelStore } from "$lib/preferences/agentModel.svelte";
import { availableModelsQueryOptions } from "./modelQueries";

export class DefaultAgentModelStore {
  readonly #query;
  readonly #lastAgentModel: LastAgentModelStore;
  readonly #selection;

  constructor(userId: string) {
    this.#lastAgentModel = new LastAgentModelStore(userId);
    this.#query = createQuery(() => availableModelsQueryOptions(userId));
    this.#selection = $derived(
      this.#query.data === undefined
        ? undefined
        : this.#lastAgentModel.resolve(this.#query.data.models),
    );
  }

  get selection() {
    return this.#selection;
  }

  get ready() {
    return this.#query.data !== undefined;
  }
}
