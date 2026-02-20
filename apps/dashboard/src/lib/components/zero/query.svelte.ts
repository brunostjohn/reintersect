import type {
  CustomMutatorDefs,
  DefaultContext,
  DefaultSchema,
  HumanReadable,
  MaterializeOptions,
  PullRow,
  Query as QueryDef,
  QueryInternals,
  QueryOrQueryRequest,
  QueryResultDetails,
  ReadonlyJSONValue,
  Schema,
  TTL,
  Zero,
} from "@rocicorp/zero";
import type { Z } from "./Z.svelte";
import { extract, watch } from "runed";
import { getContext } from "svelte";
import { addContextToQuery } from "../../../../node_modules/@rocicorp/zero/out/zql/src/query/query-registry";
import { ZERO_CONTEXT_KEY } from "./useZero";
import { createSvelteViewFactory, type SvelteView } from "./viewFactory.svelte";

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
    contextGetter?: () => TContext,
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
        : (useZeroGeneric<TSchema, undefined, TContext>() as Z<TSchema, undefined, TContext>),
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

    // @ts-expect-error - hash is a method that exists. we erroring because the cast dont work
    this.#hash = $derived(this.#q ? this.#q.hash() : "");
    this.#options = $derived(options ? extract(options) : undefined);
    this.#firstTTL = this.#options?.ttl;

    watch(
      [() => this.#hash, () => this.#refetchKey, () => this.#id, () => this.#zero.current],
      ([_hash, _refetchKey, [id, prevId]]) => {
        if (!this.#q || id === prevId || !this.#zero.current) return;

        this.#view = this.#zero.current?.materialize(
          this.#q,
          createSvelteViewFactory(() => this.refetch()),
          this.#options,
        );

        return () => {
          if (id === prevId) return;

          this.#view?.destroy();
          this.#view = undefined;
        };
      },
    );

    watch([() => this.#options?.ttl, () => this.#view, () => this.#zero], () => {
      if (!(this.#view && this.#options?.ttl)) return;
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

  get details() {
    return this.#view?.details;
  }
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
  contextGetter?: () => TContext,
) => new Query(query, options, zeroOverride, contextGetter);
