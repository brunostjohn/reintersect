import type {
  ConnectionState,
  DefaultSchema,
  MutatorResultDetails,
  ZeroOptions,
} from "@reintersect/database/zero";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { Z } from "./Z.svelte";

const { MockZero, zeroMocks } = vi.hoisted(() => {
  const mocks = {
    close: vi.fn(async () => {}),
    mutate: vi.fn(),
    materialize: vi.fn(),
  };

  interface CapturedZeroOptions {
    onUpdateNeeded?: (reason: { type: string }) => void;
    onClientStateNotFound?: () => void;
    storageKey?: string;
  }

  class MockZeroClient {
    static instances: MockZeroClient[] = [];
    connectCalls = 0;
    wakeUpCalls = 0;
    closed = false;
    readonly options: CapturedZeroOptions;
    readonly #listeners = new Set<(state: ConnectionState) => void>();
    readonly connection = {
      state: {
        subscribe: (listener: (state: ConnectionState) => void) => {
          this.#listeners.add(listener);
          return () => this.#listeners.delete(listener);
        },
      },
      connect: () => {
        this.connectCalls += 1;
        return Promise.resolve();
      },
    };
    mutate = mocks.mutate;
    close = async () => {
      this.closed = true;
      await mocks.close();
    };
    materialize = mocks.materialize;
    wakeUp = () => {
      this.wakeUpCalls += 1;
    };

    constructor(options: CapturedZeroOptions = {}) {
      this.options = options;
      MockZeroClient.instances.push(this);
    }

    emit(state: ConnectionState) {
      for (const listener of [...this.#listeners]) listener(state);
    }
  }

  return { MockZero: MockZeroClient, zeroMocks: mocks };
});

vi.mock("@reintersect/database/zero", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/database/zero")>();
  return { ...original, Zero: MockZero };
});

vi.mock("@reintersect/database/zero/internals", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/database/zero/internals")>();
  return {
    ...original,
    asQueryInternals: (query: unknown) =>
      typeof (query as { hash?: unknown })?.hash === "function"
        ? (query as { hash: () => string })
        : original.asQueryInternals(query as never),
  };
});

const successfulMutation = { type: "success" } satisfies MutatorResultDetails;
const failedMutation = {
  type: "error",
  error: { type: "zero", message: "Not authorized" },
} satisfies MutatorResultDetails;
const request = { args: {}, mutator: { mutatorName: "test.mutation" } } as never;

class Deferred<T> {
  #reject!: (reason?: unknown) => void;
  #resolve!: (value: T) => void;
  promise = new Promise<T>((resolve, reject) => {
    this.#resolve = resolve;
    this.#reject = reject;
  });

  reject(reason: unknown) {
    this.#reject(reason);
  }

  resolve(value: T) {
    this.#resolve(value);
  }
}

const makeZ = () => {
  const state = { z: undefined as Z | undefined };
  const dispose = $effect.root(() => {
    state.z = new Z(() => ({}) as ZeroOptions);
    return () => void state.z?.close();
  });
  flushSync();

  if (state.z === undefined) throw new Error("Failed to create Zero wrapper");

  return { dispose, z: state.z };
};

interface TestContext {
  readonly product?: "web" | "pwa";
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

type TestOptions = ZeroOptions<DefaultSchema, undefined, TestContext>;

const testOptions = (userID: string, extra?: Partial<TestOptions>) =>
  ({
    userID,
    context: { memberId: "member-1", orgId: "org-1", userId: userID },
    ...extra,
  }) as unknown as TestOptions;

const createZ = (options: () => TestOptions) => {
  let z: Z<DefaultSchema, undefined, TestContext> | undefined;
  const cleanup = $effect.root(() => {
    z = new Z(options);
  });

  flushSync();
  const zero = MockZero.instances.at(-1);
  if (z === undefined || zero === undefined) throw new Error("mock zero never built");
  return { z, zero, cleanup };
};

describe("Z lifecycle", () => {
  beforeEach(() => {
    MockZero.instances.length = 0;
    zeroMocks.close.mockClear();
  });

  it("closes each initial client when its owning effect is disposed", () => {
    const first = createZ(() => testOptions("user-1"));
    const oldClient = first.zero;

    first.cleanup();

    expect(oldClient.closed).toBe(true);
    expect(zeroMocks.close).toHaveBeenCalledTimes(1);

    const second = createZ(() => testOptions("user-2"));
    expect(MockZero.instances).toHaveLength(2);
    expect(second.z.current).toBe(second.zero);
    expect(oldClient.closed).toBe(true);
    expect(second.zero.closed).toBe(false);

    second.cleanup();
    expect(second.zero.closed).toBe(true);
  });

  it("closes the initial client when its owning effect is disposed before the first flush", () => {
    const cleanup = $effect.root(() => {
      new Z(() => testOptions("user-1"));
    });
    const [zero] = MockZero.instances;

    if (zero === undefined) throw new Error("mock zero never built");

    cleanup();

    expect(zero.closed).toBe(true);
  });

  it("rebuilds when storageKey changes", () => {
    const options = $state(testOptions("user-1", { storageKey: "workspace-1" }));
    const { z, zero: first, cleanup } = createZ(() => options);

    options.storageKey = "workspace-2";
    flushSync();

    expect(MockZero.instances).toHaveLength(2);
    expect(z.current).toBe(MockZero.instances[1]);
    expect(first.closed).toBe(true);
    expect(MockZero.instances[1]?.options.storageKey).toBe("workspace-2");
    cleanup();
  });
});

describe("Z connection state", () => {
  it("treats local initialization as connecting", () => {
    const { z, zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "initializing" });
    expect(z.connecting).toBe(true);
    expect(z.connected).toBe(false);

    zero.emit({ name: "connected" });
    expect(z.connecting).toBe(false);
    expect(z.connected).toBe(true);

    cleanup();
  });
});

describe("Z server mutation settlement", () => {
  beforeEach(() => {
    zeroMocks.close.mockClear();
    zeroMocks.mutate.mockReset();
  });

  it("stores the initiating product on each mutation without changing the caller request", async () => {
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: Promise.resolve(successfulMutation),
    });
    const { z, cleanup } = createZ(() =>
      testOptions("user-1", {
        context: { memberId: "member-1", orgId: "org-1", userId: "user-1", product: "pwa" },
      }),
    );
    z.mutate(request);
    expect(zeroMocks.mutate).toHaveBeenCalledWith({
      args: { __reintersectProduct: "pwa" },
      mutator: { mutatorName: "test.mutation" },
    });
    expect(request).toEqual({ args: {}, mutator: { mutatorName: "test.mutation" } });
    await z.waitForServerMutations();
    cleanup();
  });

  it.each(["mutate", "mutateRaw", "tryMutate"] as const)(
    "%s hands Zero cloneable snapshots of nested Svelte state",
    async (method) => {
      const args = $state({ threads: [{ commentId: "reply", seenSubreplyId: "subreply" }] });
      expect(() => structuredClone(args)).toThrow();
      zeroMocks.mutate.mockImplementation((mutationRequest) => {
        expect(structuredClone(mutationRequest.args)).toEqual(args);
        return {
          client: Promise.resolve(successfulMutation),
          server: Promise.resolve(successfulMutation),
        };
      });
      const { dispose, z } = makeZ();

      expect(() =>
        z[method]({ mutator: { mutatorName: "test.mutation" }, args } as never),
      ).not.toThrow();
      const submitted = zeroMocks.mutate.mock.calls[0]?.[0].args;
      expect(submitted.threads).not.toBe(args.threads);
      expect(submitted.threads[0]).not.toBe(args.threads[0]);
      args.threads[0].seenSubreplyId = "later-subreply";
      expect(submitted.threads[0].seenSubreplyId).toBe("subreply");
      await z.waitForServerMutations();
      dispose();
    },
  );

  it("latches mutations active when the barrier starts", async () => {
    const first = new Deferred<MutatorResultDetails>();
    const second = new Deferred<MutatorResultDetails>();
    zeroMocks.mutate
      .mockReturnValueOnce({ client: Promise.resolve(successfulMutation), server: first.promise })
      .mockReturnValueOnce({ client: Promise.resolve(successfulMutation), server: second.promise });
    const { dispose, z } = makeZ();

    z.mutate(request);
    const waiting = z.waitForServerMutations();
    z.mutate(request);

    first.resolve(successfulMutation);

    await expect(waiting).resolves.toBeUndefined();
    second.resolve(successfulMutation);
    dispose();
  });

  it("reports pending and unobserved server mutations", async () => {
    const server = new Deferred<MutatorResultDetails>();
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: server.promise,
    });
    const { dispose, z } = makeZ();

    expect(z.hasOutstandingServerMutations).toBe(false);

    const mutation = z.mutate(request);
    expect(z.hasOutstandingServerMutations).toBe(true);

    server.resolve(failedMutation);
    await mutation.server;
    expect(z.hasOutstandingServerMutations).toBe(true);

    await expect(z.waitForServerMutations()).rejects.toThrow("Server mutation failed");
    await Promise.resolve();
    expect(z.hasOutstandingServerMutations).toBe(false);
    dispose();
  });

  it("reports an already-settled failure to concurrent barriers", async () => {
    const server = new Deferred<MutatorResultDetails>();
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: server.promise,
    });
    const { dispose, z } = makeZ();

    const mutation = z.mutate(request);
    server.resolve(failedMutation);
    await mutation.server;

    const first = z.waitForServerMutations();
    const second = z.waitForServerMutations();

    await expect(first).rejects.toThrow("Server mutation failed");
    await expect(second).rejects.toThrow("Server mutation failed");
    dispose();
  });

  it("retains a later failure that settles while a barrier is active", async () => {
    const firstFailure = new Deferred<MutatorResultDetails>();
    const blocker = new Deferred<MutatorResultDetails>();
    const laterFailure = new Deferred<MutatorResultDetails>();
    zeroMocks.mutate
      .mockReturnValueOnce({
        client: Promise.resolve(successfulMutation),
        server: firstFailure.promise,
      })
      .mockReturnValueOnce({
        client: Promise.resolve(successfulMutation),
        server: blocker.promise,
      })
      .mockReturnValueOnce({
        client: Promise.resolve(successfulMutation),
        server: laterFailure.promise,
      });
    const { dispose, z } = makeZ();

    const firstMutation = z.mutate(request);
    firstFailure.resolve(failedMutation);
    await firstMutation.server;

    z.mutate(request);
    const firstBarrier = z.waitForServerMutations();
    const laterMutation = z.mutate(request);
    laterFailure.resolve(failedMutation);
    await laterMutation.server;
    blocker.resolve(successfulMutation);

    await expect(firstBarrier).rejects.toThrow("Server mutation failed");
    await expect(z.waitForServerMutations()).rejects.toThrow("Server mutation failed");
    dispose();
  });

  it("reports each rejected server mutation once", async () => {
    const server = new Deferred<MutatorResultDetails>();
    const failure = new Error("Server unavailable");
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: server.promise,
    });
    const { dispose, z } = makeZ();

    z.mutate(request);
    server.reject(failure);

    await expect(z.waitForServerMutations()).rejects.toMatchObject({
      cause: failure,
      message: "Server mutation failed",
    });

    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: Promise.resolve(successfulMutation),
    });
    z.mutate(request);

    await expect(z.waitForServerMutations()).resolves.toBeUndefined();
    dispose();
  });

  it("reports a settled server error", async () => {
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: Promise.resolve(failedMutation),
    });
    const { dispose, z } = makeZ();

    z.mutate(request);

    await expect(z.waitForServerMutations()).rejects.toThrow("Server mutation failed");
    dispose();
  });

  it("times out while a server mutation remains pending", async () => {
    const server = new Deferred<MutatorResultDetails>();
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: server.promise,
    });
    const { dispose, z } = makeZ();

    z.mutate(request);

    await expect(z.waitForServerMutations({ timeoutMs: 1 })).rejects.toMatchObject({
      name: "TimeoutError",
    });

    server.resolve(successfulMutation);
    dispose();
  });

  it("simulates offline mutations before development instrumentation", async () => {
    const { dispose, z } = makeZ();
    z.__setConnectionOverride({ name: "disconnected", reason: "test" });

    const result = z.mutate(request);

    await expect(result.client).resolves.toEqual({
      type: "error",
      error: { type: "zero", message: "Offline" },
    });
    await expect(result.server).resolves.toEqual({
      type: "error",
      error: { type: "zero", message: "Offline" },
    });
    expect(zeroMocks.mutate).not.toHaveBeenCalled();
    await expect(z.waitForServerMutations()).rejects.toThrow("Server mutation failed");
    dispose();
  });

  it("fails loudly when a raw mutation has no active Zero client", async () => {
    const { dispose, z } = makeZ();
    await z.close();

    expect(() => z.mutateRaw(request)).toThrow("Zero client is not available");
    dispose();
  });

  it("drops a tried mutation when no active Zero client remains", async () => {
    const { dispose, z } = makeZ();
    await z.close();

    expect(z.tryMutate(request)).toBeUndefined();
    expect(zeroMocks.mutate).not.toHaveBeenCalled();
    dispose();
  });

  it("performs a tried mutation while the Zero client is active", async () => {
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: Promise.resolve(successfulMutation),
    });
    const { dispose, z } = makeZ();

    const mutation = z.tryMutate(request);

    expect(mutation).toBeDefined();
    expect(zeroMocks.mutate).toHaveBeenCalledOnce();
    await expect(mutation?.server).resolves.toEqual(successfulMutation);
    dispose();
  });
});

describe("Z imperative command reactivity", () => {
  beforeEach(() => {
    MockZero.instances.length = 0;
    zeroMocks.close.mockClear();
    zeroMocks.mutate.mockReset();
    zeroMocks.mutate.mockReturnValue({
      client: Promise.resolve(successfulMutation),
      server: Promise.resolve(successfulMutation),
    });
  });

  it("does not rerun a mutation effect when the client changes", () => {
    const { z, cleanup } = createZ(() => testOptions("user-1"));
    const effectRan = vi.fn();
    const disposeEffect = $effect.root(() => {
      $effect(() => {
        effectRan();
        z.mutate(request);
        z.mutateRaw(request);
        z.tryMutate(request);
      });
    });

    flushSync();
    expect(effectRan).toHaveBeenCalledOnce();
    expect(zeroMocks.mutate).toHaveBeenCalledTimes(3);

    z.__setConnectionOverride({ name: "disconnected", reason: "test" });
    flushSync();

    expect(effectRan).toHaveBeenCalledOnce();
    expect(zeroMocks.mutate).toHaveBeenCalledTimes(3);

    z.build(testOptions("user-2"));
    flushSync();

    expect(effectRan).toHaveBeenCalledOnce();
    expect(zeroMocks.mutate).toHaveBeenCalledTimes(3);
    disposeEffect();
    cleanup();
  });

  it("does not rerun connection effects when the client changes", () => {
    const { z, zero: first, cleanup } = createZ(() => testOptions("user-1"));
    const effectRan = vi.fn();
    const disposeEffect = $effect.root(() => {
      $effect(() => {
        effectRan();
        z.connect();
        z.wakeUp();
      });
    });

    flushSync();
    expect(effectRan).toHaveBeenCalledOnce();
    expect(first.connectCalls).toBe(1);
    expect(first.wakeUpCalls).toBe(1);

    z.build(testOptions("user-2"));
    flushSync();

    const second = MockZero.instances.at(-1);
    expect(effectRan).toHaveBeenCalledOnce();
    expect(second?.connectCalls).toBe(0);
    expect(second?.wakeUpCalls).toBe(0);
    disposeEffect();
    cleanup();
  });

  it("does not rerun an effect that closes the client", () => {
    const { z, cleanup } = createZ(() => testOptions("user-1"));
    const effectRan = vi.fn();
    const disposeEffect = $effect.root(() => {
      $effect(() => {
        effectRan();
        void z.close();
      });
    });

    flushSync();
    flushSync();

    expect(effectRan).toHaveBeenCalledOnce();
    z.build(testOptions("user-2"));
    flushSync();

    expect(effectRan).toHaveBeenCalledOnce();
    expect(z.current).toBe(MockZero.instances.at(-1));
    disposeEffect();
    cleanup();
  });

  it("keeps current reactive for consumers that observe client identity", () => {
    const { z, cleanup } = createZ(() => testOptions("user-1"));
    const observeCurrent = vi.fn();
    const disposeEffect = $effect.root(() => {
      $effect(() => {
        observeCurrent(z.current);
      });
    });

    flushSync();
    expect(observeCurrent).toHaveBeenCalledOnce();

    z.build(testOptions("user-2"));
    flushSync();

    expect(observeCurrent).toHaveBeenCalledTimes(2);
    expect(observeCurrent).toHaveBeenLastCalledWith(MockZero.instances.at(-1));
    disposeEffect();
    cleanup();
  });
});

describe("Z reconnect supervision", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(1);
    MockZero.instances.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test("a terminal error arms a retry that calls connect", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "error", reason: "client group killed" });
    expect(zero.connectCalls).toBe(0);

    vi.advanceTimersByTime(999);
    expect(zero.connectCalls).toBe(0);

    vi.advanceTimersByTime(1);
    expect(zero.connectCalls).toBe(1);

    cleanup();
  });

  test("needs-auth and closed never arm a retry", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "needs-auth", reason: { type: "zero-cache", reason: "expired" } });
    zero.emit({ name: "closed", reason: "shut down" });
    vi.advanceTimersByTime(120_000);

    expect(zero.connectCalls).toBe(0);
    cleanup();
  });

  test("leaving the error state cancels the pending retry", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "error", reason: "boom" });
    zero.emit({ name: "connecting" });
    vi.advanceTimersByTime(120_000);

    expect(zero.connectCalls).toBe(0);
    cleanup();
  });

  test("retry delays double per failed cycle and cap at 30s", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));
    const expectRetryAfter = (delay: number, calls: number) => {
      vi.advanceTimersByTime(delay - 1);
      expect(zero.connectCalls).toBe(calls - 1);
      vi.advanceTimersByTime(1);
      expect(zero.connectCalls).toBe(calls);
    };
    const failCycle = () => {
      zero.emit({ name: "connecting" });
      zero.emit({ name: "error", reason: "boom" });
    };

    zero.emit({ name: "error", reason: "boom" });
    expectRetryAfter(1000, 1);
    failCycle();
    expectRetryAfter(2000, 2);
    failCycle();
    expectRetryAfter(4000, 3);
    failCycle();
    expectRetryAfter(8000, 4);
    failCycle();
    expectRetryAfter(16_000, 5);
    failCycle();
    expectRetryAfter(30_000, 6);
    failCycle();
    expectRetryAfter(30_000, 7);

    cleanup();
  });

  test("a successful connection resets the backoff", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "error", reason: "boom" });
    vi.advanceTimersByTime(1000);
    expect(zero.connectCalls).toBe(1);

    zero.emit({ name: "connecting" });
    zero.emit({ name: "error", reason: "boom" });
    vi.advanceTimersByTime(2000);
    expect(zero.connectCalls).toBe(2);

    zero.emit({ name: "connecting" });
    zero.emit({ name: "connected" });
    zero.emit({ name: "error", reason: "boom" });
    vi.advanceTimersByTime(1000);
    expect(zero.connectCalls).toBe(3);

    cleanup();
  });

  test("teardown cancels the pending retry", async () => {
    const { z, zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "error", reason: "boom" });
    await z.close();
    vi.advanceTimersByTime(120_000);

    expect(zero.connectCalls).toBe(0);
    cleanup();
  });

  test("a client swap cancels the previous client's retry", () => {
    let userID = $state("user-1");
    const { zero: first, cleanup } = createZ(() => testOptions(userID));

    first.emit({ name: "error", reason: "boom" });
    userID = "user-2";
    flushSync();

    const second = MockZero.instances.at(-1);
    expect(second).not.toBe(first);
    vi.advanceTimersByTime(120_000);

    expect(first.connectCalls).toBe(0);
    expect(second?.connectCalls).toBe(0);
    cleanup();
  });

  test("a terminal update-needed reason suppresses reconnect retries", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.emit({ name: "error", reason: "protocol mismatch" });
    zero.options.onUpdateNeeded?.({ type: "VersionNotSupported" });
    vi.advanceTimersByTime(120_000);
    expect(zero.connectCalls).toBe(0);

    zero.emit({ name: "error", reason: "protocol mismatch" });
    vi.advanceTimersByTime(120_000);
    expect(zero.connectCalls).toBe(0);

    cleanup();
  });

  test("NewClientGroup keeps reconnect supervision armed", () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.options.onUpdateNeeded?.({ type: "NewClientGroup" });
    zero.emit({ name: "error", reason: "boom" });
    vi.advanceTimersByTime(1000);

    expect(zero.connectCalls).toBe(1);
    cleanup();
  });

  test("forwards update-needed reasons to the caller's handler", () => {
    const onUpdateNeeded = vi.fn();
    const { zero, cleanup } = createZ(() => testOptions("user-1", { onUpdateNeeded }));

    zero.options.onUpdateNeeded?.({ type: "SchemaVersionNotSupported" });

    expect(onUpdateNeeded).toHaveBeenCalledWith({ type: "SchemaVersionNotSupported" });
    cleanup();
  });
});

describe("Z client rotation", () => {
  beforeEach(() => {
    MockZero.instances.length = 0;
    zeroMocks.close.mockClear();
  });

  const settleRotation = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  test("client-state-not-found rotates the client in place", async () => {
    const { z, zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.options.onClientStateNotFound?.();
    await settleRotation();

    const replacement = MockZero.instances.at(-1);
    expect(MockZero.instances).toHaveLength(2);
    expect(replacement).not.toBe(zero);
    expect(zeroMocks.close).toHaveBeenCalledTimes(1);
    expect(z.rotationCount).toBe(1);
    expect(z.current).toBe(replacement);
    cleanup();
  });

  test("re-entrant callbacks rotate once", async () => {
    const { z, zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.options.onClientStateNotFound?.();
    zero.options.onClientStateNotFound?.();
    await settleRotation();

    expect(MockZero.instances).toHaveLength(2);
    expect(z.rotationCount).toBe(1);
    cleanup();
  });

  test("the circuit breaker stops runaway rotations", async () => {
    const { z, cleanup } = createZ(() => testOptions("user-1"));

    for (const _attempt of [1, 2, 3, 4]) {
      MockZero.instances.at(-1)?.options.onClientStateNotFound?.();
      await settleRotation();
    }

    expect(MockZero.instances).toHaveLength(4);
    expect(z.rotationCount).toBe(3);
    expect(z.rotationLimited).toBe(true);
    cleanup();
  });

  test("a caller-supplied handler replaces the built-in rotation", async () => {
    const onClientStateNotFound = vi.fn();
    const { z, zero, cleanup } = createZ(() => testOptions("user-1", { onClientStateNotFound }));

    zero.options.onClientStateNotFound?.();
    await settleRotation();

    expect(onClientStateNotFound).toHaveBeenCalledTimes(1);
    expect(MockZero.instances).toHaveLength(1);
    expect(z.rotationCount).toBe(0);
    cleanup();
  });

  test("does not rotate after the owning effect is disposed", async () => {
    const { zero, cleanup } = createZ(() => testOptions("user-1"));

    zero.options.onClientStateNotFound?.();
    cleanup();
    await settleRotation();

    expect(MockZero.instances).toHaveLength(1);
    expect(zero.closed).toBe(true);
  });

  test("does not rotate after the owning effect is disposed before the first flush", async () => {
    const cleanup = $effect.root(() => {
      new Z(() => testOptions("user-1"));
    });
    const [zero] = MockZero.instances;

    if (zero === undefined) throw new Error("mock zero never built");

    zero.options.onClientStateNotFound?.();
    cleanup();
    await settleRotation();

    expect(MockZero.instances).toHaveLength(1);
    expect(zero.closed).toBe(true);
  });
});

describe("Z view cache", () => {
  const makeView = (details: unknown) => {
    const view = {
      refCount: 0,
      details,
      ref: () => {
        view.refCount += 1;
      },
      unref: () => {
        view.refCount -= 1;
      },
      destroy: vi.fn(),
    };

    return view;
  };

  beforeEach(() => {
    zeroMocks.materialize.mockReset();
  });

  test("hands back a healthy cached view", () => {
    const { dispose, z } = makeZ();
    const healthy = makeView({ type: "complete" });
    zeroMocks.materialize.mockReturnValue(healthy);
    const query = { hash: () => "healthy-hash" } as never;

    const first = z.materialize(query, () => {});
    z.destroyView("healthy-hash");
    const second = z.materialize(query, () => {});

    expect(second).toBe(first);
    expect(healthy.destroy).not.toHaveBeenCalled();
    dispose();
  });

  test("drops a cached view that errored instead of handing it back", () => {
    const { dispose, z } = makeZ();
    const errored = makeView({ type: "error", error: { message: "boom" } });
    const replacement = makeView({ type: "complete" });
    zeroMocks.materialize.mockReturnValueOnce(errored).mockReturnValueOnce(replacement);
    const query = { hash: () => "errored-hash" } as never;

    expect(z.materialize(query, () => {})).toBe(errored);

    z.destroyView("errored-hash");

    expect(z.materialize(query, () => {})).toBe(replacement);
    expect(errored.destroy).toHaveBeenCalledOnce();
    dispose();
  });

  test("keeps an errored view that other consumers still hold", () => {
    const { dispose, z } = makeZ();
    const errored = makeView({ type: "error", error: { message: "boom" } });
    zeroMocks.materialize.mockReturnValue(errored);
    const query = { hash: () => "held-hash" } as never;

    z.materialize(query, () => {});
    const second = z.materialize(query, () => {});

    expect(second).toBe(errored);
    expect(errored.destroy).not.toHaveBeenCalled();
    dispose();
  });
});
