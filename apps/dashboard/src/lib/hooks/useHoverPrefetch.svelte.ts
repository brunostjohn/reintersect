import type { Query, Schema, PullRow, CustomMutatorDefs, TTL } from "@rocicorp/zero";
import { useZeroGeneric, Z } from "$lib/components/zero";
import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";
import { type AuthContext, useAuthContext } from "$lib/components/AuthGuard.svelte";

type MaybeArray<T> = T | T[];

interface HoverPrefetchOptions<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
> {
  queries: MaybeArray<Query>;
  ttl?: TTL;
}

const ONE_MINUTE = 5 * 60 * 1000;

type MaybeAuthGetter<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
> =
  | HoverPrefetchOptions<TSchema, TTable, TReturn>
  | ((auth: AuthContext) => HoverPrefetchOptions<TSchema, TTable, TReturn>)
  | (() => HoverPrefetchOptions<TSchema, TTable, TReturn>);

class HoverPrefetchStore<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
  TMutators extends CustomMutatorDefs | undefined = undefined,
> {
  #queries: MaybeArray<Query<TSchema, TTable, TReturn>>;
  #ttl: TTL | undefined;
  #attachment: Attachment;
  #lastPrefetch = $state<Date | null>(null);
  #isPrefetching = $state(false);

  constructor(options: MaybeAuthGetter<TSchema, TTable, TReturn>) {
    const auth = useAuthContext();

    const options__derived = $derived.by(() => {
      if (typeof options === "function") {
        return options(auth);
      }
      return options;
    });
    this.#queries = $derived(options__derived.queries);
    this.#ttl = $derived(options__derived.ttl);
    const z = useZeroGeneric<TSchema, TMutators>();

    this.#attachment = $derived((node: Element) => {
      const off = on(node, "mouseenter", () => this.#runQueries(z, this.#queries, this.#ttl));

      return () => off();
    });
  }

  async #runQueries(
    z: Z<TSchema, TMutators>,
    queries: MaybeArray<Query<TSchema, TTable, TReturn>>,
    ttl: TTL | undefined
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
          z.current.preload(query, {
            ttl,
          });
        })
      );
    } else {
      z.current.preload(queries, {
        ttl,
      });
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
  options: MaybeAuthGetter<TSchema, TTable, TReturn>
) => {
  return new HoverPrefetchStore<TSchema, TTable, TReturn, TMutators>(options);
};
