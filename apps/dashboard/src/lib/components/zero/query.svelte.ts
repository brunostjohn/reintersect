import type {
  Entry,
  HumanReadable,
  Query as QueryDef,
  ReadonlyJSONValue,
  Schema,
  TypedView,
} from "@rocicorp/zero";
import { createSubscriber } from "svelte/reactivity";
import type { Z } from "./Z.svelte";
// Not sure why, TS doesn't really want to allow the import using @rocicorp/zero directly
// this should end up as './shared/immutable.js
import type { Immutable } from "../../../../node_modules/@rocicorp/zero/out/shared/src/immutable.d.ts";
import { useZeroGeneric } from ".";
import { extract, watch } from "runed";
import { captureException } from "@sentry/sveltekit";
import { dev } from "$app/environment";
import type { AuthContext } from "../AuthGuard.svelte";
import { useAuthContext } from "../AuthGuard.svelte";

export type ResultType = "unknown" | "complete";
export type QueryResultDetails = { type: ResultType };
export type QueryResult<TReturn> = readonly [HumanReadable<TReturn>, QueryResultDetails];
export type MaybeGetter<T> = T | (() => T);
type MaybeQueryGetter<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn,
> =
  | QueryDef<TSchema, TTable, TReturn>
  | ((authContext: AuthContext) => QueryDef<TSchema, TTable, TReturn>)
  | (() => QueryDef<TSchema, TTable, TReturn>);

const emptyArray: unknown[] = [];
const defaultSnapshots = {
  singular: [undefined, { type: "unknown" }] as const,
  plural: [emptyArray, { type: "unknown" }] as const,
};

function getDefaultSnapshot<TReturn>(singular: boolean): QueryResult<TReturn> {
  return (singular ? defaultSnapshots.singular : defaultSnapshots.plural) as QueryResult<TReturn>;
}

class ViewWrapper<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn,
> {
  #view: TypedView<HumanReadable<TReturn>> | undefined = $state();
  #data = $state<Entry>({ "": undefined });
  #status = $state<QueryResultDetails>({ type: "unknown" });
  #subscribe: () => void;
  readonly #refCountMap = new WeakMap<Entry, number>();

  #query: QueryDef<TSchema, TTable, TReturn> | undefined;

  constructor(
    private query: QueryDef<TSchema, TTable, TReturn> | undefined,
    z: Z<TSchema>["current"],
    private onMaterialized: MaybeGetter<(view: ViewWrapper<TSchema, TTable, TReturn>) => void>,
    private onDematerialized: MaybeGetter<() => void>,
    private onNewData?: (data: HumanReadable<TReturn>) => void
  ) {
    // Initialize the data based on format
    this.#data = { "": query?.format.singular ? undefined : [] };

    this.#query = query;

    // Create a subscriber that manages view lifecycle

    this.#subscribe = createSubscriber((update) => {
      watch.pre([() => z, () => this.#query], () => {
        try {
          this.#materializeIfNeeded(z);
        } catch (e) {
          if (dev) console.error(e);
          captureException(e);
        }
      });

      watch.pre(
        () => this.#view,
        () => {
          if (this.#view) {
            // Pass the update function to onData so it can notify Svelte of changes
            this.#view.addListener((snap, resultType) => this.#onData(snap, resultType, update));
          }
        }
      );

      // Return cleanup function that will only be called
      // when all effects are destroyed
      return () => {
        this.#view?.destroy();
        this.#view = undefined;
        this.onDematerialized();
      };
    });
  }

  #onData = (
    snap: Immutable<HumanReadable<TReturn>>,
    resultType: ResultType,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    update: () => void // not used??
  ) => {
    const data =
      snap === undefined
        ? snap
        : (structuredClone(snap as ReadonlyJSONValue) as HumanReadable<TReturn>);
    // Clear old references
    this.#refCountMap.delete(this.#data);

    // Update data and track new references
    this.#data = { "": data };
    this.#refCountMap.set(this.#data, 1);

    this.#status = { type: resultType };

    this.onNewData?.(data);
  };

  // Not used and the applyChange method is depricated
  // #applyChange(change: Change): void {
  // 	applyChange(
  // 		this.#data,
  // 		change,
  // 		(this.query as any).schema,
  // 		'',
  // 		this.query.format,
  // 		this.#refCountMap
  // 	);
  // }

  #materializeIfNeeded(z: Z<TSchema>["current"]) {
    if (!this.#view && z && this.#query) {
      this.#view = z?.materialize(this.#query);
      this.onMaterialized(this);
    }
  }

  // Used in Svelte components
  get current(): QueryResult<TReturn> {
    // This triggers the subscription tracking
    this.#subscribe();
    const data = this.#data[""];
    return [data as HumanReadable<TReturn>, this.#status];
  }
}

class ViewStore {
  // eslint-disable-next-line
  #views = new Map<string, ViewWrapper<any, any, any>>();

  getView<TSchema extends Schema, TTable extends keyof TSchema["tables"] & string, TReturn>(
    clientID: string,
    query: QueryDef<TSchema, TTable, TReturn>,
    z: Z<TSchema>["current"],
    enabled: boolean = true,
    onNewData?: (data: HumanReadable<TReturn>) => void
  ): ViewWrapper<TSchema, TTable, TReturn> {
    if (!enabled) {
      return new ViewWrapper(
        query,
        z,
        () => {},
        () => {},
        onNewData
      );
    }

    if (this.#views.has(query.hash() + clientID)) {
      return this.#views.get(query.hash() + clientID)!;
    }

    const view = new ViewWrapper(
      query,
      z,
      (view) => {
        const lastView = this.#views.get(query.hash() + clientID);
        if (lastView && lastView !== view) {
          throw new Error("View already exists");
        }
        this.#views.set(query.hash() + clientID, view);
      },
      () => this.#views.delete(query.hash() + clientID),
      onNewData
    );
    this.#views.set(query.hash() + clientID, view);
    return view;
  }
}

export const viewStore = new ViewStore();

export class Query<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn,
> {
  #query_impl: QueryDef<TSchema, TTable, TReturn> | undefined;
  #view: ViewWrapper<TSchema, TTable, TReturn> | undefined;
  #id: string | undefined;
  #default_snapshot: QueryResult<TReturn> | [undefined, { type: "unknown" }];
  #default_snapshot_current: HumanReadable<TReturn>;
  #default_snapshot_details: QueryResultDetails;
  #view_current: HumanReadable<TReturn> | undefined;
  #view_details: QueryResultDetails | undefined;
  #dataSnapshot: HumanReadable<TReturn> | undefined;

  constructor(
    query: MaybeQueryGetter<TSchema, TTable, TReturn>,
    enabled: MaybeGetter<boolean> = true
  ) {
    const z = useZeroGeneric<TSchema>();
    const authContext = useAuthContext();
    this.#id = $derived(z?.current?.clientID);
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
    this.#default_snapshot = $derived(
      this.#query_impl
        ? getDefaultSnapshot(this.#query_impl.format.singular)
        : [undefined, { type: "unknown" }]
    );
    this.#default_snapshot_current = $derived(this.#default_snapshot[0] as HumanReadable<TReturn>);
    this.#default_snapshot_details = $derived(this.#default_snapshot[1]);
    this.#view = $derived(
      z.current && this.#id && this.#query_impl
        ? viewStore.getView<TSchema, TTable, TReturn>(
            z?.current?.clientID,
            this.#query_impl,
            z.current,
            extract(enabled),
            (data) => {
              if (data === undefined || (Array.isArray(data) && data.length === 0)) return;
              this.#dataSnapshot = data;
            }
          )
        : undefined
    );

    this.#view_current = $derived(this.#view?.current[0]);
    this.#view_details = $derived(this.#view?.current[1]);
  }

  get current() {
    if (this.#view_current === this.#default_snapshot_current && this.#dataSnapshot) {
      return this.#dataSnapshot;
    }

    return this.#view_current ?? this.#default_snapshot_current;
  }

  get details() {
    return (this.#view_details ?? this.#dataSnapshot)
      ? { type: "complete" }
      : this.#default_snapshot_details;
  }

  get hasData() {
    return this.current !== this.#default_snapshot_current;
  }

  get isFetching() {
    return this.details.type !== "complete";
  }
}

export const useZeroQuery = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn,
>(
  query: MaybeQueryGetter<TSchema, TTable, TReturn>,
  enabled: MaybeGetter<boolean> = true
) => {
  return new Query(query, enabled);
};
