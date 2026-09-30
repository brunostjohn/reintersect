import { queries } from "@reintersect/zero";
import { uniqueMemoryTexts } from "@reintersect/zero/helpers";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { useMentionAdapter } from "./searchContext";

export interface MentionMemoryFact {
  readonly id: string;
  readonly text: string;
  readonly createdAt: number;
}

export interface MentionMemoryEntity {
  readonly kind: "member" | "circle";
  readonly id: string;
}

class MentionMemoryFactsStore {
  readonly #adapter = useMentionAdapter();
  #target: MentionMemoryEntity | undefined;
  #factsQuery;
  #facts: readonly MentionMemoryFact[];

  constructor(entity: () => MentionMemoryEntity | undefined) {
    this.#target = $derived(this.#adapter.memoryFacts?.enabled === true ? entity() : undefined);
    this.#factsQuery = useZeroQuery(
      () => {
        const target = this.#target;
        if (!target) return undefined;

        return queries.memories.entityFacts({ kind: target.kind, id: target.id });
      },
      { ttl: "30s" },
    );
    this.#facts = $derived(
      this.#factsQuery.complete ? uniqueMemoryTexts(this.#factsQuery.current ?? []) : [],
    );
  }

  get facts() {
    return this.#facts;
  }

  get noun() {
    return this.#target === undefined ? undefined : this.#adapter.memoryFacts?.noun;
  }

  get loading() {
    return this.#target !== undefined && !this.#factsQuery.complete && !this.#factsQuery.error;
  }

  get error() {
    return this.#target !== undefined && Boolean(this.#factsQuery.error);
  }

  report = (factCount: number) => {
    const target = this.#target;
    if (!target) return;

    this.#adapter.memoryFacts?.onShown?.({ entityKind: target.kind, factCount });
  };
}

export const useMentionMemoryFacts = (entity: () => MentionMemoryEntity | undefined) =>
  new MentionMemoryFactsStore(entity);
