import { extract, type MaybeGetter } from "runed";
import type { Query, Schema, PullRow, CustomMutatorDefs } from "@rocicorp/zero";
import { useZeroGeneric, Z } from "$lib/components/zero";
import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

type MaybeArray<T> = T | T[];

interface HoverPrefetchOptions<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
> {
  queries: MaybeArray<Query>;
}

const ONE_MINUTE = 5 * 60 * 1000;

class HoverPrefetchStore<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
  TMutators extends CustomMutatorDefs | undefined = undefined,
> {
  #queries: MaybeArray<Query<TSchema, TTable, TReturn>>;
  #attachment: Attachment;
  #lastPrefetch = $state<Date | null>(null);
  #isPrefetching = $state(false);

  constructor(options: MaybeGetter<HoverPrefetchOptions<TSchema, TTable, TReturn>>) {
    this.#queries = $derived(extract(options).queries);
    const z = useZeroGeneric<TSchema, TMutators>();

    this.#attachment = $derived((node: Element) => {
      const off = on(node, "mouseenter", () => this.#runQueries(z, this.#queries));

      return () => off();
    });
  }

  async #runQueries(
    z: Z<TSchema, TMutators>,
    queries: MaybeArray<Query<TSchema, TTable, TReturn>>
  ) {
    if (
      this.#isPrefetching ||
      (this.#lastPrefetch instanceof Date && this.#lastPrefetch.getTime() + ONE_MINUTE > Date.now())
    )
      return;

    this.#isPrefetching = true;

    if (Array.isArray(queries)) {
      await Promise.all(
        queries.map(async (query) => {
          z.current.preload(query);
        })
      );
    } else {
      z.current.preload(queries);
    }

    this.#lastPrefetch = new Date();
    this.#isPrefetching = false;
  }

  get attachment() {
    return this.#attachment;
  }

  get lastPrefetch() {
    return this.#lastPrefetch;
  }

  get isPrefetching() {
    return this.#isPrefetching;
  }
}

export const useHoverPrefetch = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
  TMutators extends CustomMutatorDefs | undefined = undefined,
>(
  options: MaybeGetter<HoverPrefetchOptions<TSchema, TTable, TReturn>>
) => {
  return new HoverPrefetchStore<TSchema, TTable, TReturn, TMutators>(options);
};
