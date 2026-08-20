import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ActionFeedbackOptions, ActionFeedbackStore } from "./useActionFeedback.svelte";

const TOOLTIPS = { completed: "Copied!", failed: "Failed", idle: "Copy", running: "Copying..." };

const mountStore = (options: Partial<ActionFeedbackOptions> = {}) => {
  const holder: { store?: ActionFeedbackStore } = {};

  const cleanup = $effect.root(() => {
    holder.store = new ActionFeedbackStore(() => ({ tooltips: TOOLTIPS, ...options }));
  });
  flushSync();

  const { store } = holder;
  if (!store) throw new Error("Expected an action feedback store");

  return { cleanup, store };
};

const deferred = <T>() => {
  const handles: { reject?: (reason: unknown) => void; resolve?: (value: T) => void } = {};
  const promise = new Promise<T>((resolve, reject) => {
    handles.resolve = resolve;
    handles.reject = reject;
  });

  return { promise, reject: handles.reject!, resolve: handles.resolve! };
};

describe("ActionFeedbackStore runningDelay", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("enters running synchronously when no delay is configured", () => {
    const { cleanup, store } = mountStore();
    const action = deferred<void>();

    void store.run(() => action.promise);
    flushSync();

    expect(store.status).toBe("running");

    action.resolve();
    cleanup();
  });

  it("never shows running when the action settles inside the grace period", async () => {
    const { cleanup, store } = mountStore({
      completedDuration: Duration.millis(1000),
      runningDelay: Duration.millis(50),
      runningMinDuration: Duration.millis(250),
    });
    const action = deferred<void>();

    const run = store.run(() => action.promise);
    flushSync();
    expect(store.status).toBe("idle");

    await vi.advanceTimersByTimeAsync(10);
    action.resolve();
    await run;
    flushSync();

    expect(store.status).toBe("completed");
    cleanup();
  });

  it("shows running once the grace period elapses and holds it for the minimum duration", async () => {
    const { cleanup, store } = mountStore({
      runningDelay: Duration.millis(50),
      runningMinDuration: Duration.millis(250),
    });
    const action = deferred<void>();

    const run = store.run(() => action.promise);
    flushSync();
    expect(store.status).toBe("idle");

    await vi.advanceTimersByTimeAsync(50);
    flushSync();
    expect(store.status).toBe("running");

    action.resolve();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(store.status).toBe("running");

    await vi.advanceTimersByTimeAsync(250);
    await run;
    flushSync();
    expect(store.status).toBe("completed");

    cleanup();
  });

  it("fails without ever showing running when a fast action rejects", async () => {
    const { cleanup, store } = mountStore({
      failedDuration: Duration.millis(1000),
      runningDelay: Duration.millis(50),
      showFailedState: true,
    });
    const action = deferred<void>();

    const run = store.run(() => action.promise).catch(() => undefined);
    flushSync();
    expect(store.status).toBe("idle");

    action.reject(new Error("nope"));
    await run;
    flushSync();

    expect(store.status).toBe("failed");
    cleanup();
  });

  it("ignores a second run while the first is still inside the grace period", async () => {
    const { cleanup, store } = mountStore({ runningDelay: Duration.millis(50) });
    const first = deferred<string>();
    const second = vi.fn(() => "second");

    const run = store.run(() => first.promise);
    flushSync();

    await store.run(second);
    expect(second).not.toHaveBeenCalled();

    first.resolve("first");
    await run;
    cleanup();
  });
});
