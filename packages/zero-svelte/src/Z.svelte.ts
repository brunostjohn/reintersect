/// <reference types="@reintersect/zero" />
import {
  type ConnectionState,
  type CustomMutatorDefs,
  type DefaultSchema,
  type MaterializeOptions,
  type MutateRequest,
  type MutatorResultDetails,
  type PullRow,
  type Query,
  type ReadonlyJSONValue,
  type Schema,
  Zero,
  type ZeroOptions,
  type ZeroSchema,
} from "@reintersect/database/zero";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { DEV as dev } from "esm-env";
import fjsh from "fast-json-stable-hash";
import { Hashery } from "hashery";
import { watch } from "runed";
import { SvelteMap } from "svelte/reactivity";
import { createSvelteViewFactory, type SvelteView } from "./viewFactory.svelte";

export class Z<
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  } = DefaultSchema,
  MD extends CustomMutatorDefs | undefined = undefined,
  C extends { readonly memberId: string; readonly orgId: string; readonly userId: string } = {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  },
> {
  #zero: Zero<TSchema, MD, C> | null = $state(null);
  #connection = $state<ConnectionState>();
  #connectionOverride = $state<ConnectionState | null>(null);
  #context = $state<C | undefined>(undefined);

  #connectionUnsubscribe?: () => void;
  #views = new SvelteMap<
    string,
    { queryArgs: ReadonlyJSONValue | undefined; queryName: string | undefined; view: SvelteView }
  >();
  #mutationMap = new SvelteMap<
    string,
    {
      args: ReadonlyJSONValue;
      timestamp: number;
      mutatorName: string;
      hash: string;
      serverResult: MutatorResultDetails | null;
      clientResult: MutatorResultDetails | null;
      clientTime: number | null;
      serverTime: number | null;
    }
  >();

  get __views() {
    return this.#views;
  }

  get __mutationMap() {
    return this.#mutationMap;
  }

  constructor(z_options: () => ZeroOptions<TSchema, MD, C>) {
    this.build(z_options());

    // watch.pre ensures Zero rebuilds before Query effects fire,
    // preventing queries from materializing against a stale instance.
    watch.pre(
      [z_options, () => z_options().context, () => z_options().schema, () => z_options().mutators],
      () => {
        this.build(z_options());
        return () => this.close();
      },
    );
  }

  connect() {
    this.#zero?.connection.connect();
  }

  wakeUp(options?: { keepAlive?: boolean }) {
    this.#zero?.wakeUp(options);
  }

  /** Synchronous state cleanup — returns the old Zero instance for async closing. */
  #teardown(): Zero<TSchema, MD, C> | null {
    const zero = this.#zero;
    if (zero) {
      this.#connectionUnsubscribe?.();
      this.#views.clear();
      this.#zero = null;
    }
    return zero;
  }

  async close() {
    await this.#teardown()?.close();
  }

  get query(): Zero<TSchema, MD, C>["query"] | undefined {
    return this.#zero?.query;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mutate(mr: MutateRequest<any, TSchema, C, any>) {
    if (!this.#zero)
      return {
        server: Promise.resolve({} as MutatorResultDetails),
        client: Promise.resolve({} as MutatorResultDetails),
      };

    if (dev) {
      const hashery = new Hashery();

      const stringified = fjsh.stringify(mr.args);
      const hash = hashery.toHashSync(`${mr.mutator.mutatorName}-${stringified}`);

      const mutateLogEntry = {
        mutatorName: mr.mutator.mutatorName,
        args: mr.args,
        hash,
        timestamp: Date.now(),
        serverResult: null as MutatorResultDetails | null,
        clientResult: null as MutatorResultDetails | null,
        clientTime: null as number | null,
        serverTime: null as number | null,
      };

      this.#mutationMap.set(mutateLogEntry.hash, mutateLogEntry);

      const timeNow = performance.now();
      const { client, server } = this.#zero.mutate(mr);

      const newClient = client.then((data) => {
        mutateLogEntry.clientResult = data;
        mutateLogEntry.clientTime = performance.now() - timeNow;
        this.#mutationMap.set(mutateLogEntry.hash, mutateLogEntry);
        return data;
      });

      const newServer = server.then((data) => {
        mutateLogEntry.serverResult = data;
        mutateLogEntry.serverTime = performance.now() - timeNow;
        this.#mutationMap.set(mutateLogEntry.hash, mutateLogEntry);
        return data;
      });

      return { server: newServer, client: newClient };
    }

    if (
      dev &&
      this.#connectionOverride &&
      (this.#connectionOverride.name === "disconnected" ||
        this.#connectionOverride.name === "needs-auth" ||
        this.#connectionOverride.name === "error" ||
        this.#connectionOverride.name === "closed")
    ) {
      const deets: MutatorResultDetails = {
        type: "error",
        error: {
          type: "zero",
          message: "Offline",
        },
      };

      return { server: Promise.resolve(deets), client: Promise.resolve(deets) };
    }

    return this.#zero.mutate(mr);
  }

  get clientID(): string | undefined {
    return this.#zero?.clientID;
  }

  /**
   * The session context ({ memberId, orgId, userId }) the current Zero instance was built with.
   * Undefined until a client has been built. Useful for consumers (e.g. embedded editors) that
   * receive a Z via context but have no access to the app's auth context.
   */
  get context(): C | undefined {
    return this.#context;
  }

  get userID(): string | undefined {
    return this.#zero?.userID;
  }

  get connection(): ConnectionState | undefined {
    if (this.#connectionOverride) {
      return this.#connectionOverride;
    }
    return this.#connection;
  }

  get __connectionOverriden(): boolean {
    return this.#connectionOverride !== null;
  }

  __setConnectionOverride(connection: ConnectionState | null) {
    this.#connectionOverride = connection;
  }

  get connecting() {
    return this.connection?.name === "connecting";
  }
  get connected() {
    return this.connection?.name === "connected";
  }

  get disconnected() {
    return this.connection?.name === "disconnected";
  }

  get errored() {
    return this.connection?.name === "error" || this.connection?.name === "needs-auth";
  }

  get closed() {
    return this.connection?.name === "closed";
  }
  /**
   * @deprecated Use direct accessors or methods instead. ie z.query, z?.mutate, z.build
   */
  get current(): Zero<TSchema, MD, C> | null {
    return this.#zero;
  }

  materialize<
    TTable extends keyof TSchema["tables"] & string,
    TInput extends ReadonlyJSONValue | undefined,
    TOutput extends ReadonlyJSONValue | undefined,
    TSchema extends ZeroSchema,
    TReturn = PullRow<TTable, TSchema>,
    // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  >(
    query: Query<TTable, TSchema, TReturn>,
    refetch: () => void,
    options?: MaterializeOptions,
    queryArgs?: ReadonlyJSONValue,
    queryName?: string,
  ): SvelteView {
    // @ts-expect-error - this is an issue with type resolution that doesnt need fixing for now
    const internals = asQueryInternals(query);
    const hash = internals.hash();

    const viewMaybe = this.#views.get(hash);

    if (viewMaybe) {
      viewMaybe.view.ref();
      this.#views.set(hash, { queryArgs, queryName, view: viewMaybe.view });
      return viewMaybe.view;
    }

    const view = this.#zero?.materialize<SvelteView, TTable, TInput, TOutput, TReturn>?.(
      // @ts-expect-error - this is an issue with type resolution that doesnt need fixing for now
      query,
      createSvelteViewFactory(() => refetch()),
      options,
    );

    if (!view) throw new Error("Failed to materialize query");

    view.ref();
    this.#views.set(hash, { queryArgs, queryName, view });

    return view;
  }

  destroyView(hash: string) {
    const view = this.#views.get(hash);
    if (!view) return;
    view.view.unref();

    if (view.view.refCount === 0) {
      view.view.destroy();
      this.#views.delete(hash);
    }
  }

  build(z_options: ZeroOptions<TSchema, MD, C>) {
    if (dev) {
      console.debug("[zero-svelte] build", z_options);
    }
    // Svelte can't await async cleanup in reactive contexts
    // We'll clean up what we can for local state, and the old instance
    // can be closed asynchronously on its own time.
    void this.#teardown()?.close();

    this.#zero = new Zero<TSchema, MD, C>(z_options);
    this.#context = z_options.context;

    // Subscribe to connection status changes
    this.#connectionUnsubscribe = this.#zero.connection.state.subscribe((connection) => {
      this.#connection = connection;
    });
  }
}
