import type { MentionDataAdapter, MentionMemoryEntity, MentionMemoryFact } from "./types";
import { isQuerySettled } from "#svelte/adapters/reactiveQuery.ts";
import { useOptionalMentionAdapter } from "./searchContext";

class MentionMemoryFactsStore {
  readonly #adapter = useOptionalMentionAdapter();
  #target: MentionMemoryEntity | undefined;
  #factsQuery;
  #settled: boolean;
  #facts: readonly MentionMemoryFact[];

  constructor(data: MentionDataAdapter, entity: () => MentionMemoryEntity | undefined) {
    this.#target = $derived(this.#adapter?.memoryFacts?.enabled === true ? entity() : undefined);
    this.#factsQuery = data.useMemoryFacts?.(() => this.#target);
    this.#settled = $derived(this.#factsQuery !== undefined && isQuerySettled(this.#factsQuery));
    this.#facts = $derived(this.#settled ? (this.#factsQuery?.current ?? []) : []);
  }

  get facts() {
    return this.#facts;
  }

  get noun() {
    return this.#target === undefined ? undefined : this.#adapter?.memoryFacts?.noun;
  }

  get loading() {
    return this.#target !== undefined && this.#factsQuery !== undefined && !this.#settled;
  }

  get error() {
    return this.#target !== undefined && this.#factsQuery?.status === "error";
  }

  report = (factCount: number) => {
    const target = this.#target;
    if (!target) return;

    this.#adapter?.memoryFacts?.onShown?.({ entityKind: target.kind, factCount });
  };
}

export const useMentionMemoryFacts = (
  data: MentionDataAdapter,
  entity: () => MentionMemoryEntity | undefined,
) => new MentionMemoryFactsStore(data, entity);
