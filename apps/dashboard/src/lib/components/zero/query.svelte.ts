import type {
  DefaultContext,
  DefaultSchema,
  Entry,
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
} from "@rocicorp/zero";
// Not sure why, TS doesn't really want to allow the import using @rocicorp/zero directly
// this should end up as './shared/immutable.js
import { useZeroGeneric } from ".";
import { extract, watch } from "runed";
import type { AuthContext } from "../AuthGuard.svelte";
import { useAuthContext } from "../AuthGuard.svelte";
import { asQueryInternals } from "../../../../node_modules/@rocicorp/zero/out/zql/src/query/query-internals";
import { addContextToQuery } from "../../../../node_modules/@rocicorp/zero/out/zql/src/query/query-registry";
import { createSvelteViewFactory, SvelteView } from "./viewFactory.svelte";
// import type { Entry } from "../../../../node_modules/@rocicorp/zero/out/zero-client/src/mod";

export type ResultType = "unknown" | "complete";
export type QueryResult<TReturn> = readonly [HumanReadable<TReturn>, QueryResultDetails];
export type MaybeGetter<T> = T | (() => T);
type MaybeQueryGetter<
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TSchema extends Schema = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext = DefaultContext,
> =
  | QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>
  | ((
      authContext: AuthContext
    ) => QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>)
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
  #entry = $state<Entry>();
  #details = $state<QueryResultDetails>();
  #refetchKey = $state<number>(0);
  #view = $state<SvelteView>();

  constructor(
    query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
    options?: MaybeGetter<MaterializeOptions>,
    zeroOverride?: Zero<TSchema, undefined, TContext>
  ) {
    const z = zeroOverride
      ? { current: zeroOverride, clientID: zeroOverride.clientID }
      : useZeroGeneric<TSchema, undefined, TContext>();
    const authContext = useAuthContext();
    this.#id = $derived(z.clientID);
    this.#query_impl = $derived.by(() => {
      if (typeof query === "function") {
        const getter = query;
        const gotten = getter(authContext);
        if (gotten === undefined) return undefined;
        return gotten;
      }
      if (query === undefined) return undefined;
      return query;
    });
    this.#q = $derived(
      this.#query_impl ? addContextToQuery(this.#query_impl!, z.current.context) : undefined
    );
    this.#qi = $derived(this.#q ? asQueryInternals(this.#q) : undefined);
    this.#hash = $derived(this.#qi ? this.#qi.hash() : "");
    this.#options = $derived(options ? extract(options) : undefined);

    watch(
      [() => this.#hash, () => this.#refetchKey, () => this.#id, () => this.#refetchKey],
      () => {
        if (!this.#q) return;

        this.#view = z.current.materialize(
          this.#q,
          createSvelteViewFactory(([entry, details]) => {
            this.#entry = entry;
            this.#details = details;
          }),
          this.#options
        );

        return () => {
          this.#view?.destroy();
          this.#view = undefined;
        };
      }
    );

    watch([() => this.#options, () => this.#view], () => {
      if (!this.#view || !this.#options?.ttl) return;

      this.#view.updateTTL(this.#options?.ttl);
    });
  }

  refetch() {
    this.#refetchKey++;
  }

  get current() {
    return this.#entry as HumanReadable<TReturn>;
  }

  // get current() {
  //   // if (this.#view_current === this.#default_snapshot_current && this.#dataSnapshot) {
  //     // return this.#dataSnapshot;
  //   // }

  //   // return this.#view_current ?? this.#default_snapshot_current;
  // }

  get details() {
    return this.#details;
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

export const useZeroQuery = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TReturn = PullRow<TTable, TSchema>,
  TContext = DefaultContext,
>(
  query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
  options?: MaybeGetter<MaterializeOptions>,
  zeroOverride?: Zero<TSchema, undefined, TContext>
) => {
  return new Query(query, options, zeroOverride);
};
