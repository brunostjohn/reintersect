import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RowUpgrades } from "./rowUpgrades.svelte";

const FRAME_MS = 16;

const mountUpgrades = () => {
  const gate = $state({ ready: false });
  const holder: { upgrades?: RowUpgrades } = {};
  const cleanup = $effect.root(() => {
    holder.upgrades = new RowUpgrades(() => gate.ready);
  });
  flushSync();

  const { upgrades } = holder;
  if (!upgrades) throw new Error("Expected row upgrades");

  const setReady = (ready: boolean) => {
    gate.ready = ready;
    flushSync();
  };

  return { upgrades, setReady, cleanup };
};

describe("RowUpgrades", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("holds queued upgrades while not ready and drains them once ready", () => {
    const { upgrades, setReady, cleanup } = mountUpgrades();
    const upgrade = vi.fn();

    upgrades.request(upgrade);
    vi.advanceTimersByTime(FRAME_MS * 3);

    expect(upgrade).not.toHaveBeenCalled();

    setReady(true);
    vi.advanceTimersByTime(FRAME_MS);

    expect(upgrade).toHaveBeenCalledOnce();
    cleanup();
  });

  test("stops granting upgrades when readiness drops mid-queue", () => {
    const { upgrades, setReady, cleanup } = mountUpgrades();
    const first = vi.fn();
    const second = vi.fn();

    setReady(true);
    upgrades.request(first);
    vi.advanceTimersByTime(FRAME_MS);
    setReady(false);
    upgrades.request(second);
    vi.advanceTimersByTime(FRAME_MS * 3);

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();

    setReady(true);
    vi.advanceTimersByTime(FRAME_MS);

    expect(second).toHaveBeenCalledOnce();
    cleanup();
  });

  test("flushes a frame's granted upgrades together instead of once per row", () => {
    const { upgrades, setReady, cleanup } = mountUpgrades();
    const rows = $state({ live: 0 });
    const flushes = { count: 0 };
    const stopWatching = $effect.root(() => {
      $effect(() => {
        void rows.live;
        flushes.count += 1;
      });
    });
    flushSync();
    flushes.count = 0;

    setReady(true);
    Array.from({ length: 3 }, () =>
      upgrades.request(() => {
        rows.live += 1;
      }),
    );
    vi.advanceTimersByTime(FRAME_MS);

    expect(rows.live).toBe(3);
    expect(flushes.count).toBe(1);
    stopWatching();
    cleanup();
  });

  test("grows the grant while frames fit the budget, shrinks it to the floor when they overrun, and resets once the queue empties", () => {
    const clock = { now: 0 };
    vi.spyOn(performance, "now").mockImplementation(() => clock.now);
    const { upgrades, setReady, cleanup } = mountUpgrades();
    const cost = { ms: 0 };
    const granted = { count: 0 };
    const requestRows = (count: number) =>
      Array.from({ length: count }, () =>
        upgrades.request(() => {
          granted.count += 1;
          clock.now += cost.ms;
        }),
      );
    const grantedPerFrame = (frames: number) =>
      Array.from({ length: frames }, () => {
        vi.advanceTimersByTime(FRAME_MS);
        return granted.count;
      });

    setReady(true);
    requestRows(30);

    expect(grantedPerFrame(3)).toEqual([3, 9, 17]);

    cost.ms = 10;

    expect(grantedPerFrame(3)).toEqual([25, 29, 30]);

    requestRows(5);

    expect(grantedPerFrame(1)).toEqual([33]);
    cleanup();
  });
});
