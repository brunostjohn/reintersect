import type { ConversationType } from "@reintersect/database/browser";
import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
import { createQuery } from "@tanstack/svelte-query";
import { Array } from "effect";
import { LastAgentModelStore } from "$lib/preferences/agentModel.svelte";
import { availableModelsQueryOptions } from "./modelQueries";

export class DefaultAgentModelStore {
  readonly #agent: () => ConversationType;
  readonly #query;
  readonly #lastAgentModels;
  readonly #models;
  readonly #selection;

  constructor(userId: string, agent: () => ConversationType = () => "reintersect") {
    this.#agent = agent;
    this.#query = createQuery(() => availableModelsQueryOptions(userId));
    this.#lastAgentModels = {
      reintersect: new LastAgentModelStore(userId, "reintersect"),
      claudeCode: new LastAgentModelStore(userId, "claudeCode"),
      codex: new LastAgentModelStore(userId, "codex"),
    } satisfies Record<ConversationType, LastAgentModelStore>;
    this.#models = $derived(
      Array.filter(this.#query.data?.models ?? [], (model) =>
        conversationTypeAllowsProvider(this.#agent(), model.provider),
      ),
    );
    this.#selection = $derived(
      this.#query.data === undefined
        ? undefined
        : this.#lastAgentModels[this.#agent()].resolve(this.#models),
    );
  }

  get models() {
    return this.#models;
  }

  get selection() {
    return this.#selection;
  }

  get ready() {
    return this.#query.data !== undefined;
  }

  get loading() {
    return this.#query.isLoading;
  }

  get failed() {
    return this.#query.isError;
  }

  remember(selection: AgentModelSelection) {
    this.#lastAgentModels[this.#agent()].set(selection);
  }
}
