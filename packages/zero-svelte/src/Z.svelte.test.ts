import type { MutatorResultDetails, ZeroOptions } from "@reintersect/database/zero";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Z } from "./Z.svelte";

const zeroMocks = vi.hoisted(() => ({
  close: vi.fn(async () => {}),
  mutate: vi.fn(),
  subscribe: vi.fn(() => () => {}),
}));

vi.mock("@reintersect/database/zero", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/database/zero")>();

  class TestZero {
    connection = { state: { subscribe: zeroMocks.subscribe } };
    mutate = zeroMocks.mutate;
    close = zeroMocks.close;
  }

  return { ...original, Zero: TestZero };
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

describe("Z server mutation settlement", () => {
  beforeEach(() => {
    zeroMocks.close.mockClear();
    zeroMocks.mutate.mockReset();
    zeroMocks.subscribe.mockClear();
  });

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
});
