import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECONNECT_MAX_ATTEMPTS } from "./reconnectBackoff";
import {
  type ReconnectAttemptRecord,
  StreamReconnectScheduler,
} from "./streamReconnectScheduler.svelte";

interface SchedulerHarness {
  streamId: string | null;
  attempts: number;
  idle: boolean;
  attached: boolean;
  suspended: boolean;
}

const mount = (initial: Partial<SchedulerHarness> = {}) => {
  const harness = $state<SchedulerHarness>({
    streamId: "stream-1",
    attempts: 0,
    idle: true,
    attached: false,
    suspended: false,
    ...initial,
  });
  const calls = { records: [] as ReconnectAttemptRecord[], attaches: 0 };
  const holder = $state.raw<{ scheduler?: StreamReconnectScheduler }>({});
  const cleanup = $effect.root(() => {
    holder.scheduler = new StreamReconnectScheduler({
      streamId: () => harness.streamId,
      attempts: () => harness.attempts,
      isChatIdle: () => harness.idle,
      isAttached: () => harness.attached,
      isSuspended: () => harness.suspended,
      recordAttempt: (record) => {
        calls.records.push(record);
        harness.attempts = record.attempts;
      },
      attach: () => {
        calls.attaches += 1;
        harness.attached = true;
      },
      random: () => 0.5,
    });
  });

  flushSync();

  return {
    harness,
    calls,
    cleanup,
    get scheduler() {
      return holder.scheduler as StreamReconnectScheduler;
    },
  };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("StreamReconnectScheduler", () => {
  it("attaches immediately to a stream it has never held", () => {
    const mounted = mount();

    vi.advanceTimersByTime(0);
    flushSync();

    expect(mounted.calls.attaches).toBe(1);
    expect(mounted.calls.records).toEqual([{ streamId: "stream-1", attempts: 1 }]);

    mounted.cleanup();
  });

  it("re-arms a held stream with the settle floor plus jitter", () => {
    const mounted = mount({ attached: true });

    mounted.harness.attached = false;
    flushSync();

    vi.advanceTimersByTime(1999);
    flushSync();
    expect(mounted.calls.attaches).toBe(0);

    vi.advanceTimersByTime(1);
    flushSync();
    expect(mounted.calls.attaches).toBe(1);
    expect(mounted.calls.records).toEqual([{ streamId: "stream-1", attempts: 1 }]);

    mounted.cleanup();
  });

  it("exhausts after the attempt budget", () => {
    const mounted = mount({ attached: true, attempts: RECONNECT_MAX_ATTEMPTS - 1 });

    mounted.harness.attached = false;
    flushSync();

    vi.advanceTimersByTime(1500 + 7500);
    flushSync();
    expect(mounted.calls.attaches).toBe(1);
    expect(mounted.harness.attempts).toBe(RECONNECT_MAX_ATTEMPTS);

    mounted.harness.attached = false;
    flushSync();

    expect(mounted.scheduler.hasExhaustedAttempts).toBe(true);
    vi.advanceTimersByTime(60_000);
    flushSync();
    expect(mounted.calls.attaches).toBe(1);

    mounted.cleanup();
  });

  it("never arms without a live idle detached unsuspended stream", () => {
    const variants = [
      { streamId: null },
      { attached: true },
      { idle: false },
      { suspended: true },
    ] satisfies Partial<SchedulerHarness>[];

    for (const variant of variants) {
      const mounted = mount(variant);

      vi.advanceTimersByTime(60_000);
      flushSync();
      expect(mounted.calls.attaches).toBe(0);

      mounted.cleanup();
    }
  });

  it("wakes on visibility and online events, resetting the budget", () => {
    const mounted = mount({ attached: true, attempts: RECONNECT_MAX_ATTEMPTS });

    mounted.harness.attached = false;
    flushSync();
    expect(mounted.scheduler.hasExhaustedAttempts).toBe(true);

    window.dispatchEvent(new Event("online"));
    flushSync();

    expect(mounted.calls.attaches).toBe(1);
    expect(mounted.calls.records).toEqual([{ streamId: "stream-1", attempts: 1 }]);
    expect(mounted.scheduler.hasExhaustedAttempts).toBe(false);

    mounted.cleanup();
  });

  it("cancels a pending timer when a wake attaches first", () => {
    const mounted = mount({ attached: true });

    mounted.harness.attached = false;
    flushSync();

    document.dispatchEvent(new Event("visibilitychange"));
    flushSync();
    expect(mounted.calls.attaches).toBe(1);

    vi.advanceTimersByTime(60_000);
    flushSync();
    expect(mounted.calls.attaches).toBe(1);

    mounted.cleanup();
  });

  it("ignores hidden visibility changes", () => {
    const mounted = mount({ attached: true });

    mounted.harness.attached = false;
    flushSync();

    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    flushSync();

    expect(mounted.calls.attaches).toBe(0);

    mounted.cleanup();
  });
});
