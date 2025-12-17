import type {
  DefaultContext,
  DefaultSchema,
  HumanReadable,
  PullRow,
  Query as QueryDef,
  QueryOrQueryRequest,
  ReadonlyJSONValue,
  Schema,
  QueryResultDetails,
  QueryInternals,
  MaterializeOptions,
  Zero,
  CustomMutatorDefs,
  TTL,
} from "@rocicorp/zero";
// Not sure why, TS doesn't really want to allow the import using @rocicorp/zero directly
// this should end up a, Zs './shared/immutable.js
import { extract, watch } from "runed";
import { addContextToQuery } from "../../../../node_modules/@rocicorp/zero/out/zql/src/query/query-registry";
import { createSvelteViewFactory, SvelteView } from "./viewFactory.svelte";
import { getContext } from "svelte";
import type { Z } from "./Z.svelte";
import { ZERO_CONTEXT_KEY } from "./useZero";
// import type { Entry } from "../../../../node_modules/@rocicorp/zero/out/zero-client/src/mod";

export function useZeroGeneric<
  S extends Schema = DefaultSchema,
  MD extends CustomMutatorDefs | undefined = undefined,
  C = DefaultContext,
>(): Z<S, MD, C> {
  const zero = getContext(ZERO_CONTEXT_KEY);
  if (zero === undefined) {
    throw new Error("useZero must be used within a ZeroProvider");
  }
  return zero as Z<S, MD, C>;
}

export type ResultType = "unknown" | "complete";
export type QueryResult<TReturn> = readonly [HumanReadable<TReturn>, QueryResultDetails];
export type MaybeGetter<T> = T | (() => T);
export type MaybeQueryGetter<
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TSchema extends Schema = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext = DefaultContext,
> =
  | QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>
  | ((ctx: TContext) => QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>)
  | (() => QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>);

const emptyArray: unknown[] = [];
const defaultSnapshots = {
  singular: [undefined, { type: "unknown" }] as const,
  plural: [emptyArray, { type: "unknown" }] as const,
};

function getDefaultSnapshot<TReturn>(singular: boolean): QueryResult<TReturn> {
  return (singular ? defaultSnapshots.singular : defaultSnapshots.plural) as QueryResult<TReturn>;
}

export class Query<
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TSchema extends Schema = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext = DefaultContext,
> {
  #query_impl: QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext> | undefined;
  #q: QueryDef<TTable, TSchema, TReturn> | undefined;
  #qi: QueryInternals<TTable, TSchema, TReturn> | undefined;
  #options: MaterializeOptions | undefined;
  #id: string;
  #hash: string;
  #refetchKey = $state<number>(0);
  #view = $state<SvelteView>();
  #firstTTL: TTL | undefined;
  #zero:
    | Z<TSchema, undefined, TContext>
    | { current: Zero<TSchema, undefined, TContext>; get clientID(): string };
  #zeroOverride: Zero<TSchema, undefined, TContext> | undefined;

  constructor(
    query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
    options?: MaybeGetter<MaterializeOptions>,
    zeroOverride?: () => Zero<TSchema, undefined, TContext>,
    contextGetter?: () => TContext
  ) {
    this.#zeroOverride = $derived(zeroOverride ? extract(zeroOverride) : undefined);
    this.#zero = $derived(
      zeroOverride
        ? {
            current: this.#zeroOverride!,
            get clientID() {
              return extract(zeroOverride).clientID;
            },
          }
        : (useZeroGeneric<TSchema, undefined, TContext>() as Z<TSchema, undefined, TContext>)
    );
    const ctx = contextGetter?.();
    this.#id = $derived(this.#zero?.clientID);
    this.#query_impl = $derived.by(() => {
      if (typeof query === "function") {
        const getter = query;
        const gotten = getter(ctx as NonNullable<TContext>);
        if (gotten === undefined) return undefined;
        return gotten;
      }
      if (query === undefined) return undefined;
      return query;
    });

    this.#q = $derived(this.#query_impl ? addContextToQuery(this.#query_impl, ctx) : undefined);
    // this.#qi = $derived(this.#q ? asQueryInternals(this.#q) : undefined);

    // @ts-expect-error - hash is not a method on the query object, it exists. no idea why we erroring.
    this.#hash = $derived(this.#q ? this.#q.hash() : "");
    this.#options = $derived(options ? extract(options) : undefined);
    this.#firstTTL = this.#options?.ttl;

    watch(
      [() => this.#hash, () => this.#refetchKey, () => this.#id],
      ([_hash, _refetchKey, [id, prevId]]) => {
        if (!this.#q || id === prevId) return;

        this.#view = this.#zero.current.materialize(
          this.#q,
          createSvelteViewFactory(() => this.refetch()),
          this.#options
        );

        return () => {
          if (id === prevId) return;

          this.#view?.destroy();
          this.#view = undefined;
        };
      }
    );

    watch([() => this.#options?.ttl, () => this.#view, () => this.#zero], () => {
      if (!this.#view || !this.#options?.ttl) return;
      if (this.#firstTTL === this.#options?.ttl) return;

      this.#view.updateTTL(this.#options?.ttl);
    });
  }

  refetch() {
    this.#refetchKey++;
  }

  get current() {
    return this.#view?.current as HumanReadable<TReturn>;
  }

  // get current() {
  //   // if (this.#view_current === this.#default_snapshot_current && this.#dataSnapshot) {
  //     // return this.#dataSnapshot;
  //   // }

  //   // return this.#view_current ?? this.#default_snapshot_current;
  // }

  get details() {
    return this.#view?.details;
  }

  // get details() {
  // //   return (this.#view_details ?? this.#dataSnapshot)
  // //     ? { type: "complete" }
  // //     : this.#default_snapshot_details;
  // }

  // get hasData() {
  //   // return this.current !== this.#default_snapshot_current;
  // }

  // get isFetching() {
  //   // return this.details.type !== "complete";
  // }
}

export const useZeroQueryWithContext = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TReturn = PullRow<TTable, TSchema>,
  TContext = DefaultContext,
>(
  query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
  options?: MaybeGetter<MaterializeOptions>,
  zeroOverride?: () => Zero<TSchema, undefined, TContext>,
  contextGetter?: () => TContext
) => {
  return new Query(query, options, zeroOverride, contextGetter);
};
