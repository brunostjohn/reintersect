import type { FromAdapter, ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import { describe, expectTypeOf, it } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";

interface PersonData {
  readonly name: string;
  readonly avatarUrl: string | null;
}

interface PersonSlot {
  readonly usePerson: FromAdapter<PersonData, { readonly id: string }>;
}

describe("FromAdapter", () => {
  it("accepts an adapter whose data matches the node's declared shape", () => {
    const slot: PersonSlot = {
      usePerson: () => settledQuery<PersonData>({ name: "Ada", avatarUrl: null }),
    };

    expectTypeOf(slot.usePerson).parameter(0).toEqualTypeOf<() => { readonly id: string }>();
    expectTypeOf(slot.usePerson).returns.toEqualTypeOf<ReactiveQuery<PersonData>>();
  });

  it("rejects an adapter that returns the wrong shape", () => {
    const slot: PersonSlot = {
      // @ts-expect-error the node needs `name`, not `displayName`
      usePerson: () => settledQuery({ displayName: "Ada", avatarUrl: null }),
    };

    expectTypeOf(slot).toEqualTypeOf<PersonSlot>();
  });

  it("takes no argument thunk when the node needs no arguments", () => {
    const useEmojiMap: FromAdapter<ReadonlyMap<string, string>> = () => settledQuery(new Map());

    expectTypeOf(useEmojiMap).parameters.toEqualTypeOf<[]>();
  });
});
