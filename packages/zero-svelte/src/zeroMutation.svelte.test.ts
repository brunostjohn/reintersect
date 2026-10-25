// @vitest-environment jsdom

import type { Mutator, MutatorResultDetails } from "@reintersect/database/zero";
import type {
  ZeroMutationErrorNotifier,
  ZeroMutationErrorReporter,
  ZeroMutationOptions,
} from "./types";
import type { TestMutationArgs, TestMutationContext } from "./ZeroMutationHarnessInner.test.svelte";
import { onlineManager, QueryClient } from "@tanstack/svelte-query";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import ZeroMutationHarness from "./ZeroMutationHarness.test.svelte";
import { createUseZeroMutation } from "./zeroMutation.svelte";

const success = { type: "success" } satisfies MutatorResultDetails;
const clientFailure = {
  type: "error",
  error: { type: "zero", message: "Client rejected" },
} satisfies MutatorResultDetails;
const serverFailure = {
  type: "error",
  error: { type: "app", message: "Server rejected", details: undefined },
} satisfies MutatorResultDetails;
const clientClosedFailure = {
  type: "error",
  error: { type: "zero", message: "Zero was explicitly closed by calling zero.close()" },
} satisfies MutatorResultDetails;

const mutator = ((args: TestMutationArgs) => ({
  args,
  mutator: { mutatorName: "test.update" },
})) as unknown as Mutator<TestMutationArgs>;

const inferMutationContext = () =>
  createUseZeroMutation(() => undefined)(() => ({
    errorMessage: "Could not update",
    mutator,
    onMutate: () => ({ token: "captured" }),
    onSuccess: (_args, context) => {
      expectTypeOf(context).toEqualTypeOf<{ token: string } | undefined>();
    },
  }));

void inferMutationContext;

const mounted: Array<ReturnType<typeof mount>> = [];

class Deferred {
  readonly promise: Promise<MutatorResultDetails>;
  #resolve!: (value: MutatorResultDetails) => void;

  constructor() {
    this.promise = new Promise((resolve) => {
      this.#resolve = resolve;
    });
  }

  resolve(value: MutatorResultDetails) {
    this.#resolve(value);
  }
}

const deferred = () => new Deferred();

const mountHarness = (
  definition: () => ZeroMutationOptions<TestMutationArgs, TestMutationContext>,
) => {
  const reportMutationError = vi.fn<ZeroMutationErrorReporter>();
  const notifyMutationError = vi.fn<ZeroMutationErrorNotifier>();
  const mutateRaw = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const harness = mount(ZeroMutationHarness, {
    props: {
      definition,
      notifyMutationError,
      queryClient,
      reportMutationError,
      zero: { mutateRaw },
    },
    target: document.body,
  });
  mounted.push(harness);
  flushSync();
  const destroy = async () => {
    const index = mounted.indexOf(harness);
    if (index >= 0) mounted.splice(index, 1);
    await unmount(harness);
  };
  return { destroy, harness, mutateRaw, notifyMutationError, queryClient, reportMutationError };
};

afterEach(async () => {
  onlineManager.setOnline(true);
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("useZeroMutation", () => {
  it("creates no mutation and no cache subscription until the first mutate", async () => {
    const { harness, mutateRaw, queryClient } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
    }));
    const cache = queryClient.getMutationCache();

    expect(cache.getAll()).toHaveLength(0);
    expect(cache.hasListeners()).toBe(false);
    expect(harness.isPending()).toBe(false);

    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: Promise.resolve(success),
    });
    await harness.execute({ id: "one" });

    expect(cache.getAll()).toHaveLength(1);
    expect(cache.getAll()[0]?.meta).toMatchObject({ zeroMutation: true });
    expect(cache.hasListeners()).toBe(false);
  });

  it("lets Zero execute its optimistic mutation while TanStack is offline", async () => {
    onlineManager.setOnline(false);
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
    }));
    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: Promise.resolve(success),
    });

    await expect(harness.execute({ id: "one" })).resolves.toBeUndefined();

    expect(mutateRaw).toHaveBeenCalledOnce();
  });

  it("runs optimistic success before reacting to a late server failure", async () => {
    const client = deferred();
    const server = deferred();
    const events: string[] = [];
    const context = { token: "captured" };
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onMutate: () => {
        events.push("mutate");
        return context;
      },
      onSuccess: (_args, captured) => {
        events.push(`success:${captured?.token}`);
      },
      onError: (failure, _args, captured) => {
        events.push(`error:${failure.phase}:${captured?.token}`);
      },
      onServerFailure: (failure, _args, captured) => {
        events.push(`rollback:${failure.phase}:${captured?.token}`);
      },
    }));
    mutateRaw.mockImplementation(() => {
      events.push("raw");
      return { client: client.promise, server: server.promise };
    });

    const task = harness.execute({ id: "one" });
    flushSync();
    expect(harness.isPending()).toBe(true);
    expect(events).toEqual(["mutate"]);

    await Promise.resolve();
    expect(events).toEqual(["mutate", "raw"]);

    client.resolve(success);
    await task;
    flushSync();
    expect(events).toEqual(["mutate", "raw", "success:captured"]);
    expect(harness.isPending()).toBe(false);

    server.resolve(serverFailure);
    await vi.waitFor(() => expect(events).toHaveLength(5));

    expect(events).toEqual([
      "mutate",
      "raw",
      "success:captured",
      "error:server:captured",
      "rollback:server:captured",
    ]);
    expect(reportMutationError).toHaveBeenCalledExactlyOnceWith({
      error: serverFailure.error,
      mutatorName: "test.update",
      phase: "server",
    });
    expect(notifyMutationError).toHaveBeenCalledExactlyOnceWith({
      error: serverFailure.error,
      errorMessage: "Could not update",
      mutatorName: "test.update",
      phase: "server",
    });
  });

  it("forwards a missing user-facing message to the host notifier", async () => {
    const server = deferred();
    const { harness, mutateRaw, notifyMutationError } = mountHarness(() => ({ mutator }));
    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: server.promise,
    });

    await harness.execute({ id: "one" });
    server.resolve(serverFailure);
    await vi.waitFor(() => expect(notifyMutationError).toHaveBeenCalledOnce());

    expect(notifyMutationError).toHaveBeenCalledExactlyOnceWith({
      error: serverFailure.error,
      errorMessage: undefined,
      mutatorName: "test.update",
      phase: "server",
    });
  });

  it("reports without notifying when the caller handles the failure itself", async () => {
    const server = deferred();
    const onError = vi.fn();
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      mutator,
      notifyError: false,
      onError,
    }));
    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: server.promise,
    });

    await harness.execute({ id: "one" });
    server.resolve(serverFailure);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());

    expect(reportMutationError).toHaveBeenCalledExactlyOnceWith({
      error: serverFailure.error,
      mutatorName: "test.update",
      phase: "server",
    });
    expect(notifyMutationError).not.toHaveBeenCalled();
  });

  it("still notifies when a caller that handles failures throws from its handler", async () => {
    const client = deferred();
    const handlerDefect = new Error("handler broke");
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      mutator,
      notifyError: false,
      onError: () => {
        throw handlerDefect;
      },
    }));
    mutateRaw.mockReturnValue({ client: client.promise, server: client.promise });

    const task = harness.execute({ id: "one" });
    client.resolve(clientFailure);
    await expect(task).resolves.toBeUndefined();

    expect(reportMutationError).toHaveBeenCalledTimes(2);
    expect(notifyMutationError).toHaveBeenCalledExactlyOnceWith({
      error: handlerDefect,
      errorMessage: undefined,
      mutatorName: "test.update",
      phase: "lifecycle",
    });
  });

  it("reports an explicit client close without notifying the signed-out user", async () => {
    const server = deferred();
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
    }));
    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: server.promise,
    });

    await harness.execute({ id: "one" });
    server.resolve(clientClosedFailure);
    await vi.waitFor(() => expect(reportMutationError).toHaveBeenCalledOnce());

    expect(reportMutationError).toHaveBeenCalledExactlyOnceWith({
      error: clientClosedFailure.error,
      mutatorName: "test.update",
      phase: "server",
    });
    expect(notifyMutationError).not.toHaveBeenCalled();
  });

  it("reports a mirrored client failure once and skips optimistic callbacks", async () => {
    const client = deferred();
    const server = deferred();
    const onSuccess = vi.fn();
    const onServerFailure = vi.fn();
    const onError = vi.fn();
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onError,
      onServerFailure,
      onSuccess,
    }));
    mutateRaw.mockReturnValue({ client: client.promise, server: server.promise });

    const task = harness.execute({ id: "one" });
    client.resolve(clientFailure);
    server.resolve(clientFailure);
    await expect(task).resolves.toBeUndefined();

    expect(onError).toHaveBeenCalledExactlyOnceWith(
      { error: clientFailure.error, phase: "client" },
      { id: "one" },
      undefined,
    );
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onServerFailure).not.toHaveBeenCalled();
    expect(reportMutationError).toHaveBeenCalledOnce();
    expect(notifyMutationError).toHaveBeenCalledOnce();
  });

  it("keeps an authoritative mutation pending through server settlement", async () => {
    const client = deferred();
    const server = deferred();
    const onSuccess = vi.fn();
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onSuccess,
      settlement: "authoritative",
    }));
    mutateRaw.mockReturnValue({ client: client.promise, server: server.promise });

    const task = harness.execute({ id: "one" });
    client.resolve(success);
    await Promise.resolve();
    flushSync();

    expect(harness.isPending()).toBe(true);
    expect(onSuccess).not.toHaveBeenCalled();

    server.resolve(success);
    await task;
    flushSync();

    expect(harness.isPending()).toBe(false);
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("snapshots reactive configuration for each invocation", async () => {
    const client = deferred();
    const server = deferred();
    const firstSuccess = vi.fn();
    const secondSuccess = vi.fn();
    const selection = $state({ first: true });
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: selection.first ? "First" : "Second",
      mutator,
      onSuccess: selection.first ? firstSuccess : secondSuccess,
    }));
    mutateRaw.mockReturnValue({ client: client.promise, server: server.promise });

    const task = harness.execute({ id: "one" });
    selection.first = false;
    client.resolve(success);
    server.resolve(success);
    await task;

    expect(firstSuccess).toHaveBeenCalledOnce();
    expect(secondSuccess).not.toHaveBeenCalled();
  });

  it("keeps declaration lifecycle handlers after component destruction", async () => {
    const client = deferred();
    const server = deferred();
    const onSuccess = vi.fn();
    const onServerFailure = vi.fn();
    const { destroy, harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(
      () => ({
        errorMessage: "Could not update",
        mutator,
        onServerFailure,
        onSuccess,
      }),
    );
    mutateRaw.mockReturnValue({ client: client.promise, server: server.promise });

    const task = harness.execute({ id: "one" });
    await destroy();

    client.resolve(success);
    await task;
    server.resolve(serverFailure);
    await vi.waitFor(() => expect(onServerFailure).toHaveBeenCalledOnce());

    expect(onSuccess).toHaveBeenCalledOnce();
    expect(reportMutationError).toHaveBeenCalledOnce();
    expect(notifyMutationError).toHaveBeenCalledOnce();
  });

  it("reports lifecycle defects and preserves rejection for awaiting callers", async () => {
    const defect = new Error("Navigation failed");
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onSuccess: () => {
        throw defect;
      },
    }));
    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: Promise.resolve(success),
    });

    await expect(harness.execute({ id: "one" })).rejects.toBe(defect);
    expect(reportMutationError).toHaveBeenCalledExactlyOnceWith({
      error: defect,
      mutatorName: "test.update",
      phase: "lifecycle",
    });
    expect(notifyMutationError).toHaveBeenCalledExactlyOnceWith({
      error: defect,
      errorMessage: "Could not update",
      mutatorName: "test.update",
      phase: "lifecycle",
    });
  });

  it("observes server failure after an optimistic success callback rejects", async () => {
    const defect = new Error("Navigation failed");
    const server = deferred();
    const onServerFailure = vi.fn();
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onServerFailure,
      onSuccess: () => {
        throw defect;
      },
    }));
    mutateRaw.mockReturnValue({
      client: Promise.resolve(success),
      server: server.promise,
    });

    await expect(harness.execute({ id: "one" })).rejects.toBe(defect);
    server.resolve(serverFailure);
    await vi.waitFor(() => expect(onServerFailure).toHaveBeenCalledOnce());

    expect(reportMutationError).toHaveBeenCalledWith({
      error: defect,
      mutatorName: "test.update",
      phase: "lifecycle",
    });
    expect(reportMutationError).toHaveBeenCalledWith({
      error: serverFailure.error,
      mutatorName: "test.update",
      phase: "server",
    });
    expect(notifyMutationError).toHaveBeenCalledTimes(2);
  });

  it("reports a definition defect before preserving its rejection", async () => {
    const defect = new Error("Definition failed");
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => {
      throw defect;
    });

    await expect(harness.execute({ id: "one" })).rejects.toBe(defect);

    expect(mutateRaw).not.toHaveBeenCalled();
    expect(reportMutationError).toHaveBeenCalledExactlyOnceWith({
      error: defect,
      mutatorName: "unknown",
      phase: "lifecycle",
    });
    expect(notifyMutationError).toHaveBeenCalledExactlyOnceWith({
      error: defect,
      errorMessage: undefined,
      mutatorName: "unknown",
      phase: "lifecycle",
    });
  });

  it("reports a request-construction defect through the configured lifecycle", async () => {
    const defect = new Error("Request failed");
    const onError = vi.fn();
    const throwingMutator = (() => {
      throw defect;
    }) as unknown as typeof mutator;
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator: throwingMutator,
      onError,
    }));

    await expect(harness.execute({ id: "one" })).rejects.toBe(defect);

    const failure = { error: defect, phase: "lifecycle" as const };
    expect(mutateRaw).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure, { id: "one" }, undefined);
    expect(reportMutationError).toHaveBeenCalledExactlyOnceWith({
      ...failure,
      mutatorName: "unknown",
    });
    expect(notifyMutationError).toHaveBeenCalledExactlyOnceWith({
      ...failure,
      errorMessage: "Could not update",
      mutatorName: "unknown",
    });
  });

  it("tracks concurrent optimistic client phases", async () => {
    const firstClient = deferred();
    const secondClient = deferred();
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
    }));
    mutateRaw
      .mockReturnValueOnce({ client: firstClient.promise, server: Promise.resolve(success) })
      .mockReturnValueOnce({ client: secondClient.promise, server: Promise.resolve(success) });

    const first = harness.execute({ id: "one" });
    const second = harness.execute({ id: "two" });
    flushSync();
    expect(harness.isPending()).toBe(true);

    firstClient.resolve(success);
    await first;
    flushSync();
    expect(harness.isPending()).toBe(true);

    secondClient.resolve(success);
    await second;
    flushSync();
    expect(harness.isPending()).toBe(false);
  });

  it("scopes pending to the invocation key across concurrent mutations", async () => {
    const firstClient = deferred();
    const secondClient = deferred();
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: "Could not update",
      key: (args) => args.id,
      mutator,
    }));
    mutateRaw
      .mockReturnValueOnce({ client: firstClient.promise, server: Promise.resolve(success) })
      .mockReturnValueOnce({ client: secondClient.promise, server: Promise.resolve(success) });

    const first = harness.execute({ id: "one" });
    const second = harness.execute({ id: "two" });
    flushSync();
    expect(harness.isPendingFor("one")).toBe(true);
    expect(harness.isPendingFor("two")).toBe(true);
    expect(harness.isPendingFor("three")).toBe(false);

    firstClient.resolve(success);
    await first;
    flushSync();
    expect(harness.isPendingFor("one")).toBe(false);
    expect(harness.isPendingFor("two")).toBe(true);

    secondClient.resolve(clientFailure);
    await second;
    flushSync();
    expect(harness.isPendingFor("two")).toBe(false);
  });

  it("keeps a key pending until every invocation on it settles", async () => {
    const firstClient = deferred();
    const secondClient = deferred();
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: "Could not update",
      key: (args) => args.id,
      mutator,
    }));
    mutateRaw
      .mockReturnValueOnce({ client: firstClient.promise, server: Promise.resolve(success) })
      .mockReturnValueOnce({ client: secondClient.promise, server: Promise.resolve(success) });

    const first = harness.execute({ id: "one" });
    const second = harness.execute({ id: "one" });
    flushSync();
    expect(harness.isPendingFor("one")).toBe(true);

    firstClient.resolve(success);
    await first;
    flushSync();
    expect(harness.isPendingFor("one")).toBe(true);

    secondClient.resolve(success);
    await second;
    flushSync();
    expect(harness.isPendingFor("one")).toBe(false);
  });

  it("settles a successful server phase after optimistic success", async () => {
    const server = deferred();
    const onSuccess = vi.fn();
    const onServerSettled = vi.fn();
    const { harness, mutateRaw } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onServerSettled,
      onSuccess,
    }));
    mutateRaw.mockReturnValue({ client: Promise.resolve(success), server: server.promise });

    await harness.execute({ id: "one" });
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith({ id: "one" }, undefined);
    expect(onServerSettled).not.toHaveBeenCalled();

    server.resolve(success);
    await vi.waitFor(() => expect(onServerSettled).toHaveBeenCalledOnce());

    expect(onServerSettled).toHaveBeenCalledExactlyOnceWith(
      { type: "success" },
      { id: "one" },
      undefined,
    );
  });

  it("runs onServerFailure before onServerSettled on a server failure", async () => {
    const server = deferred();
    const order: string[] = [];
    const onServerFailure = vi.fn(() => {
      order.push("failure");
    });
    const onServerSettled = vi.fn(() => {
      order.push("settled");
    });
    const { harness, mutateRaw, notifyMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onServerFailure,
      onServerSettled,
    }));
    mutateRaw.mockReturnValue({ client: Promise.resolve(success), server: server.promise });

    await harness.execute({ id: "one" });
    server.resolve(serverFailure);
    await vi.waitFor(() => expect(onServerSettled).toHaveBeenCalledOnce());

    const failure = { error: serverFailure.error, phase: "server" as const };
    expect(onServerFailure).toHaveBeenCalledExactlyOnceWith(failure, { id: "one" }, undefined);
    expect(onServerSettled).toHaveBeenCalledExactlyOnceWith(
      { failure, type: "failure" },
      { id: "one" },
      undefined,
    );
    expect(order).toEqual(["failure", "settled"]);
    expect(notifyMutationError).toHaveBeenCalledOnce();
  });

  it("settles the server outcome even when onServerFailure throws", async () => {
    const defect = new Error("Rollback failed");
    const server = deferred();
    const onServerSettled = vi.fn();
    const { harness, mutateRaw, notifyMutationError, reportMutationError } = mountHarness(() => ({
      errorMessage: "Could not update",
      mutator,
      onServerFailure: () => {
        throw defect;
      },
      onServerSettled,
    }));
    mutateRaw.mockReturnValue({ client: Promise.resolve(success), server: server.promise });

    await harness.execute({ id: "one" });
    server.resolve(serverFailure);
    await vi.waitFor(() => expect(onServerSettled).toHaveBeenCalledOnce());

    const failure = { error: serverFailure.error, phase: "server" as const };
    expect(onServerSettled).toHaveBeenCalledExactlyOnceWith(
      { failure, type: "failure" },
      { id: "one" },
      undefined,
    );
    expect(reportMutationError).toHaveBeenCalledWith({
      error: defect,
      mutatorName: "test.update",
      phase: "lifecycle",
    });
    expect(notifyMutationError).toHaveBeenCalledTimes(2);
  });
});
