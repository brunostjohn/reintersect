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
} from "@reintersect/database/zero";
import type {} from "@reintersect/zero";
import type { Z } from "./Z.svelte";
import { addContextToQuery, asQueryInternals } from "@reintersect/database/zero/internals";
import { extract, watch } from "runed";
import { getContext } from "svelte";
import { ZERO_CONTEXT_KEY } from "./context";
import { createSvelteViewFactory, type SvelteView } from "./viewFactory.svelte";

export function useZero<
  S extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  } = DefaultSchema,
  MD extends CustomMutatorDefs | undefined = undefined,
  C extends { readonly memberId: string; readonly orgId: string; readonly userId: string } = {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  },
>(): Z<S, MD, C> {
  const zero = getContext(ZERO_CONTEXT_KEY) as Z<S, MD, C> | undefined;
  if (zero === undefined) {
    throw new Error("useZero must be used within a ZeroProvider");
  }
  return zero;
}

export type ResultType = "unknown" | "cached" | "complete";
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
  | ((
      ctx: TContext,
    ) => QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext> | undefined);

const emptyArray: unknown[] = [];
const defaultSnapshots = {
  singular: [undefined, { type: "unknown" }] as const,
  plural: [emptyArray, { type: "unknown" }] as const,
};

function getDefaultSnapshot<TReturn>(singular: boolean): QueryResult<TReturn> {
  return (singular ? defaultSnapshots.singular : defaultSnapshots.plural) as QueryResult<TReturn>;
}

/**
 * A query wrapper that provides a consistent interface for querying data from Zero.
 * @see {@link useZeroQuery}
 *
 * @example
 * ```ts
 * const postsInCircleQuery = useZeroQuery((ctx) =>
 *   queries.circles.postsInCircle({ memberId: ctx.memberId, circleSlug: data.slug })
 * );
 * ```
 */
export class Query<
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  } = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
> {
  #query_impl: QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext> | undefined;
  #q: QueryDef<TTable, TSchema, TReturn> | undefined;
  #qi: QueryInternals<TTable, TSchema, TReturn> | undefined;
  #queryArgs: ReadonlyJSONValue | undefined;
  #queryName: string | undefined;
  #options: MaterializeOptions | undefined;
  #id: string;
  #hash: string;
  #refetchKey = $state<number>(0);
  #view = $state<SvelteView>();
  #materializedHash = $state<string | null>(null);
  #zero: Z<TSchema, undefined, TContext>;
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
        ? ({
            current: this.#zeroOverride!,
            get clientID() {
              return extract(zeroOverride).clientID;
            },
            // biome-ignore lint/complexity/useMaxParams: needs to match the internals
            materialize: (query, refetch, options, queryArgs, queryName) =>
              this.#zeroOverride!.materialize?.(
                // @ts-expect-error - this is something for tests so idgaf
                query,
                createSvelteViewFactory(() => refetch()),
                options,
              ),
            destroyView: (hash) => {},
          } as Z<TSchema, undefined, TContext>)
        : (useZero<TSchema, undefined, TContext>() as Z<TSchema, undefined, TContext>),
    );
    // Session context defaults to the Zero client's own context (set via ZeroOptions),
    // keeping it atomically consistent with the client. `contextGetter` remains as an
    // escape hatch for callers that need to source the context elsewhere (e.g. tests).
    const ctx = $derived(contextGetter ? contextGetter() : this.#zero?.context);

    this.#id = $derived(this.#zero?.clientID ?? "");
    this.#query_impl = $derived.by(() => {
      if (typeof query === "function") {
        // No session context yet (e.g. unauthenticated) — keep the query disabled.
        if (ctx === undefined) return undefined;
        const gotten = query(ctx);
        if (gotten === undefined) return undefined;
        return gotten;
      }
      if (query === undefined) return undefined;
      return query;
    });

    this.#queryArgs = $derived(
      this.#query_impl && "args" in this.#query_impl ? this.#query_impl.args : undefined,
    );
    this.#queryName = $derived(
      this.#query_impl && "query" in this.#query_impl && "queryName" in this.#query_impl.query
        ? this.#query_impl.query.queryName
        : undefined,
    );

    // @ts-expect-error - this is an issue with type resolution that doesnt need fixing for now
    this.#q = $derived(this.#query_impl ? addContextToQuery(this.#query_impl, ctx) : undefined);
    this.#qi = $derived(this.#q ? asQueryInternals(this.#q) : undefined);

    // @ts-expect-error - hash is a method that exists. we erroring because the cast dont work
    this.#hash = $derived(this.#q ? this.#q.hash() : "");
    this.#options = $derived(options ? extract(options) : undefined);

    // Eagerly materialize initial view to avoid a one-frame loading flash.
    // $derived values resolve synchronously on first read, and Zero's
    // materialize reads from its in-memory cache, so the view is ready
    // before the first render.
    interface MaterializedIdentity {
      hash: string;
      id: string;
      zero: unknown;
      refetchKey: number;
      ttl: TTL | undefined;
    }
    let materialized: MaterializedIdentity | null = null;

    const materializeCurrent = () => {
      const q = this.#q;
      if (q === undefined) return;
      this.#view = this.#zero.materialize?.(
        q,
        () => this.refetch(),
        this.#options,
        this.#queryArgs,
        this.#queryName,
      );
      materialized = {
        hash: this.#hash,
        id: this.#id,
        zero: this.#zero.current,
        refetchKey: this.#refetchKey,
        ttl: this.#options?.ttl,
      };
      this.#materializedHash = materialized.hash;
    };

    const releaseCurrent = () => {
      if (materialized === null) return;
      this.#zero.destroyView?.(materialized.hash);

      if (this.#zeroOverride && this.#view) {
        this.#view.destroy();
      }

      this.#view = undefined;
      materialized = null;
      this.#materializedHash = null;
    };

    if (this.#q && this.#zero?.current) {
      materializeCurrent();
    }

    watch.pre(
      [() => this.#hash, () => this.#refetchKey, () => this.#id, () => this.#zero.current],
      ([hash, refetchKey, id, zero]) => {
        if (!(this.#q && this.#zero?.current)) {
          releaseCurrent();
          return;
        }

        const unchanged =
          materialized !== null &&
          materialized.hash === hash &&
          materialized.id === id &&
          materialized.zero === zero &&
          materialized.refetchKey === refetchKey;
        if (unchanged) {
          return releaseCurrent;
        }

        releaseCurrent();
        materializeCurrent();
        return releaseCurrent;
      },
    );

    watch([() => this.#options?.ttl, () => this.#view, () => this.#zero], () => {
      const ttl = this.#options?.ttl;
      if (!(this.#view && ttl && materialized)) return;
      if (materialized.ttl === ttl) return;

      materialized.ttl = ttl;
      this.#view.updateTTL(ttl);
    });
  }

  /**
   * Refetch the query.
   */
  refetch() {
    this.#refetchKey++;
  }

  /**
   * The current result of the query.
   * If the query returns an array, it will be an array with a length of 0 if the query is still loading.
   * If the query returns a single value, it will be undefined if the query is still loading.
   */
  get current() {
    return this.#view?.current as HumanReadable<TReturn>;
  }

  /**
   * The details of the query result. {@link complete}, {@link incomplete}, {@link errored}, {@link notFound}, {@link error}
   * @see {@link QueryResultDetails}
   */
  get details() {
    return this.#view?.details;
  }

  /**
   * True while the mounted view lags the current query: the query (hash)
   * changed this flush but the materialize pre-effect has not swapped the
   * view yet. Consumers pairing `current` with query-derived positions (e.g.
   * the virtualizer window) must treat a stale read as loading, or they pair
   * the previous query's rows with the new query's coordinates.
   */
  get stale() {
    return this.#hash !== "" && this.#materializedHash !== this.#hash;
  }

  /**
   * Has the query completed loading and returned a result?
   */
  get complete() {
    return this.#view?.details?.type === "complete";
  }

  /**
   * Is the query still loading?
   * @warning This is not the same as a 404. This _could_ mean that there are results from the client, and the server is still loading.
   */
  get incomplete() {
    return this.#view?.details?.type === "unknown" || this.#view?.details?.type === "cached";
  }

  /**
   * Is the query still loading?
   * @warning This is not the same as a 404. This _could_ mean that there are results from the client, and the server is still loading.
   */
  get loading() {
    if (!this.incomplete) return false;

    if (Array.isArray(this.#view?.current) && this.#view?.current?.length === 0) return true;
    if (!Array.isArray(this.#view?.current) && this.#view?.current === undefined) return true;

    return false;
  }

  /**
   * Is the query still loading additional data from the server?
   * This means that the client has data, but the server is still loading.
   */
  get incompleteWithData() {
    if (!this.incomplete) return false;

    if (Array.isArray(this.#view?.current) && this.#view?.current?.length > 0) return true;
    if (!Array.isArray(this.#view?.current) && this.#view?.current !== undefined) return true;

    return false;
  }

  /**
   * Has the query completed and not found any results?
   */
  get notFound() {
    if (this.#view?.details?.type !== "complete") return false;

    if (Array.isArray(this.#view?.current) && this.#view?.current?.length === 0) return true;
    if (!Array.isArray(this.#view?.current) && this.#view?.current === undefined) return true;

    return false;
  }

  /**
   * The error details if the query errored.
   */
  get error() {
    if (this.#view?.details?.type !== "error") return undefined;
    return this.#view?.details?.error;
  }
}

/**
 * Full-signature query hook with test escape hatches: `zeroOverride` swaps the
 * Zero client and `contextGetter` swaps the session context (needed alongside
 * `zeroOverride`, which has no `.context`). App code should use
 * {@link useZeroQuery} instead.
 */
export const useZeroQueryWithContext = <
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  },
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
>(
  query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
  options?: MaybeGetter<MaterializeOptions>,
  zeroOverride?: () => Zero<TSchema, undefined, TContext>,
  contextGetter?: () => TContext,
) => new Query(query, options, zeroOverride, contextGetter);

/**
 * Reactive Zero query. Reads the client from context (throws without a
 * `ZeroProvider`); the session context defaults to the client's own
 * `z.context`.
 */
export const useZeroQuery = <
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  },
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
>(
  query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
  options?: MaybeGetter<MaterializeOptions>,
) => useZeroQueryWithContext<TSchema, TTable, TInput, TOutput, TReturn, TContext>(query, options);
