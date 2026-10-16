import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { PersonMentionData } from "#svelte/nodes/mention/types.ts";
import { untrack } from "svelte";
import { useMentionDataAdapter } from "#svelte/nodes/mention/dataAdapter.ts";

class MemberLookup {
  readonly #query: ReactiveQuery<PersonMentionData> | undefined;

  constructor(memberId: string | undefined) {
    const adapter = useMentionDataAdapter();

    if (adapter === undefined || memberId === undefined) return;

    this.#query = adapter.usePerson(() => ({ id: memberId }));
  }

  get current() {
    return this.#query?.current;
  }
}

export const useMember = (memberId: () => string | undefined) =>
  new MemberLookup(untrack(memberId));
