import type {} from "@reintersect/zero";
import {
  type ConnectionState,
  type CustomMutatorDefs,
  type DefaultSchema,
  type MaterializeOptions,
  type MutateRequest,
  type MutatorResult,
  type MutatorResultDetails,
  type PullRow,
  type Query,
  type ReadonlyJSONValue,
  type Schema,
  type UpdateNeededReason,
  Zero,
  type ZeroOptions,
  type ZeroSchema,
} from "@reintersect/database/zero";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { normalizeProduct } from "@reintersect/effect/product";
import { DEV as dev } from "esm-env";
import fjsh from "fast-json-stable-hash";
import { Hashery } from "hashery";
import { watch } from "runed";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { createSvelteViewFactory, type SvelteView } from "./viewFactory.svelte";

export const VIEW_KEEPALIVE_MS = 60_000;
export const MAX_DETACHED_VIEWS = 32;

export interface WaitForServerMutationsOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

const RECONNECT_BASE_DELAY_MS = 1000;
const RECONNECT_MAX_DELAY_MS = 30_000;

const ROTATION_WINDOW_MS = 60_000;
const MAX_ROTATIONS_PER_WINDOW = 3;

type ServerMutationOutcome =
  | { readonly type: "result"; readonly result: MutatorResultDetails }
  | { readonly type: "rejection"; readonly error: unknown };

interface PendingServerMutation {
  readonly id: number;
  readonly outcome: Promise<ServerMutationOutcome>;
}

interface ServerMutationFailure {
  readonly error: unknown;
  readonly mutationId: number;
}

class PendingServerMutations {
  #nextMutationId = 0;
  #pending = new Set<PendingServerMutation>();
  #unobservedFailure: ServerMutationFailure | undefined;

  get hasOutstanding() {
    return this.#pending.size > 0 || this.#unobservedFailure !== undefined;
  }

  track(server: Promise<MutatorResultDetails>) {
    const id = this.#nextMutationId++;
    const outcome = server.then(
      (result) => {
        if (result.type === "error") {
          this.#unobservedFailure = { error: result, mutationId: id };
        }
        return { type: "result", result } as const;
      },
      (error: unknown) => {
        this.#unobservedFailure = { error, mutationId: id };
        return { type: "rejection", error } as const;
      },
    );
    const mutation = { id, outcome };

    this.#pending.add(mutation);
    void outcome.finally(() => this.#pending.delete(mutation));
  }

  async wait(signal?: AbortSignal) {
    const failure = this.#unobservedFailure;
    const mutations = [...this.#pending];
    const settlement = Promise.all(mutations.map(({ outcome }) => outcome));
    const outcomes = signal ? await this.#withAbort(settlement, signal) : await settlement;
    this.#clearObservedFailure(failure, mutations);

    const outcomeFailure = outcomes.find(
      (outcome) => outcome.type === "rejection" || outcome.result.type === "error",
    );
    const cause =
      failure?.error ??
      (outcomeFailure?.type === "rejection" ? outcomeFailure.error : outcomeFailure?.result);
    if (cause !== undefined) throw new Error("Server mutation failed", { cause });
  }

  #clearObservedFailure(
    failure: ServerMutationFailure | undefined,
    mutations: readonly PendingServerMutation[],
  ) {
    queueMicrotask(() => {
      const current = this.#unobservedFailure;
      if (
        current === failure ||
        (current && mutations.some(({ id }) => id === current.mutationId))
      ) {
        this.#unobservedFailure = undefined;
      }
    });
  }

  #withAbort<T>(promise: Promise<T>, signal: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(signal.reason);
      const settle = (complete: (value: T) => void, value: T) => {
        signal.removeEventListener("abort", onAbort);
        complete(value);
      };

      if (signal.aborted) {
        onAbort();
        return;
      }

      signal.addEventListener("abort", onAbort, { once: true });
      void promise.then(
        (value) => settle(resolve, value),
        (error: unknown) => {
          signal.removeEventListener("abort", onAbort);
          reject(error);
        },
      );
    });
  }
}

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
  #activeZero: Zero<TSchema, MD, C> | null = null;
  #connection = $state<ConnectionState>();
  #connectionOverride = $state<ConnectionState | null>(null);
  #context = $state<C | undefined>(undefined);
  #rotationCount = $state(0);
  #rotationLimited = $state(false);

  readonly #rebuildFromOptions: () => void;
  #connectionUnsubscribe?: () => void;
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  #reconnectAttempt = 0;
  #rotationPending = false;
  #disposed = false;
  #rotationTimes: readonly number[] = [];
  #updateNeededTerminal = false;
  #views = new SvelteMap<
    string,
    { queryArgs: ReadonlyJSONValue | undefined; queryName: string | undefined; view: SvelteView }
  >();
  #detachedViews = new Map<string, ReturnType<typeof setTimeout>>();
  #mutationMap = new SvelteMap<
    string,
    {
      args: ReadonlyJSONValue | undefined;
      timestamp: number;
      mutatorName: string;
      hash: string;
      serverResult: MutatorResultDetails | null;
      clientResult: MutatorResultDetails | null;
      clientTime: number | null;
      serverTime: number | null;
    }
  >();
  #pendingServerMutations = new PendingServerMutations();

  get __views() {
    return this.#views;
  }

  get __mutationMap() {
    return this.#mutationMap;
  }

  constructor(z_options: () => ZeroOptions<TSchema, MD, C>) {
    this.#rebuildFromOptions = () => this.build(z_options());

    watch.pre(
      [
        () => z_options().userID,
        () => JSON.stringify(z_options().context ?? null),
        () => z_options().schema,
        () => z_options().mutators,
        () => z_options().cacheURL,
        () => z_options().kvStore,
        () => z_options().storageKey,
      ],
      () => {
        this.#rotationTimes = [];
        this.#rotationLimited = false;
        this.build(z_options());
        return () => this.close();
      },
    );

    $effect.pre(() => () => {
      this.#disposed = true;
      void this.close();
    });
  }

  connect() {
    untrack(() => this.#zero?.connection.connect());
  }

  wakeUp(options?: { keepAlive?: boolean }) {
    untrack(() => this.#zero?.wakeUp(options));
  }

  /** Synchronous state cleanup — returns the old Zero instance for async closing. */
  #teardown(): Zero<TSchema, MD, C> | null {
    return untrack(() => {
      const zero = this.#activeZero;
      if (zero) {
        this.#cancelReconnect();
        this.#reconnectAttempt = 0;
        this.#connectionUnsubscribe?.();
        for (const timer of this.#detachedViews.values()) clearTimeout(timer);
        this.#detachedViews.clear();
        for (const entry of this.#views.values()) {
          entry.view.destroy();
        }
        this.#views.clear();
        this.#activeZero = null;
        this.#zero = null;
      }
      return zero;
    });
  }

  async close() {
    await this.#teardown()?.close();
  }

  get query(): Zero<TSchema, MD, C>["query"] | undefined {
    return this.#zero?.query;
  }

  waitForServerMutations({ signal, timeoutMs }: WaitForServerMutationsOptions = {}) {
    if (timeoutMs === undefined) return this.#pendingServerMutations.wait(signal);

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    return this.#pendingServerMutations.wait(
      signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
    );
  }

  get hasOutstandingServerMutations() {
    return this.#pendingServerMutations.hasOutstanding;
  }

  mutateRaw<TInput extends ReadonlyJSONValue | undefined, TWrappedTransaction>(
    mr: MutateRequest<TInput, TSchema, C, TWrappedTransaction>,
  ): MutatorResult {
    return this.mutate(mr);
  }

  tryMutate<TInput extends ReadonlyJSONValue | undefined, TWrappedTransaction>(
    mr: MutateRequest<TInput, TSchema, C, TWrappedTransaction>,
  ): MutatorResult | undefined {
    return untrack(() => {
      const zero = this.#zero;
      return zero ? this.#mutateWithZero(zero, mr) : undefined;
    });
  }

  // biome-ignore lint/suspicious/noExplicitAny: matches Zero's branded raw mutation signature
  mutate(mr: MutateRequest<any, TSchema, C, any>) {
    return untrack(() => {
      const zero = this.#zero;
      if (!zero) {
        throw new Error("Zero client is not available");
      }

      return this.#mutateWithZero(zero, mr);
    });
  }

  #withProduct<TInput extends ReadonlyJSONValue | undefined, TWrappedTransaction>(
    request: MutateRequest<TInput, TSchema, C, TWrappedTransaction>,
  ): MutateRequest<TInput, TSchema, C, TWrappedTransaction> {
    const args = $state.snapshot(request.args as unknown) as TInput;
    if (args === undefined || args === null || typeof args !== "object" || Array.isArray(args))
      return { ...request, args };

    const product = normalizeProduct((this.#context as { product?: unknown } | undefined)?.product);
    if (product === "unknown") return { ...request, args };

    return { ...request, args: { ...args, __reintersectProduct: product } };
  }

  #mutateWithZero<TInput extends ReadonlyJSONValue | undefined, TWrappedTransaction>(
    zero: Zero<TSchema, MD, C>,
    mr: MutateRequest<TInput, TSchema, C, TWrappedTransaction>,
  ) {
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

      const result = { server: Promise.resolve(deets), client: Promise.resolve(deets) };
      this.#pendingServerMutations.track(result.server);
      return result;
    }

    if (dev) {
      const hashery = new Hashery();

      const stringified = fjsh.stringify(JSON.parse(JSON.stringify(mr.args ?? null)));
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
      const { client, server } = zero.mutate(this.#withProduct(mr));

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

      this.#pendingServerMutations.track(newServer);
      return { server: newServer, client: newClient };
    }

    const result = zero.mutate(this.#withProduct(mr));
    this.#pendingServerMutations.track(result.server);
    return result;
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
    return this.connection?.name === "initializing" || this.connection?.name === "connecting";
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
   * Number of in-place client rotations performed after `onClientStateNotFound`.
   * Watch for transitions to report rotations to telemetry.
   */
  get rotationCount(): number {
    return this.#rotationCount;
  }

  /** True once the rotation circuit breaker suppressed further rotations. */
  get rotationLimited(): boolean {
    return this.#rotationLimited;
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
    const internals = asQueryInternals(query);
    const hash = internals.hash();

    const viewMaybe = this.#views.get(hash);

    if (viewMaybe && !this.#isDiscardable(viewMaybe.view)) {
      viewMaybe.view.ref();
      this.#cancelDeferredDestroy(hash);
      return viewMaybe.view;
    }

    if (viewMaybe) {
      this.#cancelDeferredDestroy(hash);
      viewMaybe.view.destroy();
      this.#views.delete(hash);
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

  #isDiscardable(view: SvelteView) {
    return view.refCount === 0 && view.details?.type === "error";
  }

  destroyView(hash: string) {
    const view = this.#views.get(hash);
    if (!view) return;
    view.view.unref();
    if (view.view.refCount > 0) return;

    this.#cancelDeferredDestroy(hash);
    this.#detachedViews.set(
      hash,
      setTimeout(() => this.#destroyDetachedView(hash), VIEW_KEEPALIVE_MS),
    );

    if (this.#detachedViews.size > MAX_DETACHED_VIEWS) {
      const oldest = this.#detachedViews.keys().next().value;
      if (oldest !== undefined) this.#destroyDetachedView(oldest);
    }
  }

  #cancelDeferredDestroy(hash: string) {
    const timer = this.#detachedViews.get(hash);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.#detachedViews.delete(hash);
  }

  #destroyDetachedView(hash: string) {
    this.#cancelDeferredDestroy(hash);
    const entry = this.#views.get(hash);
    if (!entry || entry.view.refCount > 0) return;
    entry.view.destroy();
    this.#views.delete(hash);
  }

  build(z_options: ZeroOptions<TSchema, MD, C>) {
    if (this.#disposed) return;

    if (dev) {
      console.debug("[zero-svelte] build", z_options);
    }
    // Svelte can't await async cleanup in reactive contexts
    // We'll clean up what we can for local state, and the old instance
    // can be closed asynchronously on its own time.
    void this.#teardown()?.close();
    this.#updateNeededTerminal = false;

    const zero = new Zero<TSchema, MD, C>({
      ...z_options,
      onUpdateNeeded: (reason) => this.#handleUpdateNeeded(reason, z_options.onUpdateNeeded),
      onClientStateNotFound: z_options.onClientStateNotFound ?? (() => this.#rotateClient()),
    });
    this.#activeZero = zero;
    this.#zero = zero;
    this.#context = z_options.context;

    // Subscribe to connection status changes
    this.#connectionUnsubscribe = zero.connection.state.subscribe((connection) => {
      this.#connection = connection;
      this.#superviseReconnect(connection);
    });
  }

  #superviseReconnect(connection: ConnectionState) {
    if (connection.name === "error") {
      if (!this.#updateNeededTerminal) this.#armReconnect();
      return;
    }

    this.#cancelReconnect();
    if (connection.name === "connected") this.#reconnectAttempt = 0;
  }

  #handleUpdateNeeded(
    reason: UpdateNeededReason,
    forward: ((reason: UpdateNeededReason) => void) | undefined,
  ) {
    if (reason.type !== "NewClientGroup") {
      this.#updateNeededTerminal = true;
      this.#cancelReconnect();
    }

    forward?.(reason);
  }

  #rotateClient() {
    if (this.#disposed || this.#rotationPending || !this.#recordRotation()) return;

    this.#rotationPending = true;
    queueMicrotask(() => {
      this.#rotationPending = false;
      if (this.#disposed) return;
      this.#rebuildFromOptions();
    });
  }

  #recordRotation() {
    const now = Date.now();
    const recent = this.#rotationTimes.filter((time) => now - time < ROTATION_WINDOW_MS);

    if (recent.length >= MAX_ROTATIONS_PER_WINDOW) {
      this.#rotationLimited = true;
      return false;
    }

    this.#rotationTimes = [...recent, now];
    this.#rotationCount += 1;
    return true;
  }

  #armReconnect() {
    if (this.#reconnectTimer !== null) return;

    const cappedDelay = Math.min(
      RECONNECT_MAX_DELAY_MS,
      RECONNECT_BASE_DELAY_MS * 2 ** this.#reconnectAttempt,
    );
    this.#reconnectAttempt += 1;
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = null;
      void this.#zero?.connection.connect();
    }, Math.random() * cappedDelay);
  }

  #cancelReconnect() {
    if (this.#reconnectTimer === null) return;

    clearTimeout(this.#reconnectTimer);
    this.#reconnectTimer = null;
  }
}
