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

  it("waits for mutations started while a barrier is settling", async () => {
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

    await expect(
      Promise.race([waiting.then(() => "settled"), Promise.resolve("pending")]),
    ).resolves.toBe("pending");

    second.resolve(successfulMutation);

    await expect(waiting).resolves.toBeUndefined();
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
