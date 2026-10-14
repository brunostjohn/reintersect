import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IDLE_ARM_TIMEOUT_MS, useIdleArmed } from "./useIdleArmed.svelte";

const idleCallbacks: IdleRequestCallback[] = [];
const IDLE_DEADLINE: IdleDeadline = { didTimeout: false, timeRemaining: () => 50 };

beforeEach(() => {
  idleCallbacks.length = 0;
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) =>
    idleCallbacks.push(callback),
  );
  vi.stubGlobal("cancelIdleCallback", vi.fn());
});

afterEach(() => vi.unstubAllGlobals());

const mountIdle = (armAfter?: () => boolean) => {
  const mounted: { idle?: ReturnType<typeof useIdleArmed> } = {};
  const stop = $effect.root(() => {
    mounted.idle = useIdleArmed(IDLE_ARM_TIMEOUT_MS, armAfter);
  });
  flushSync();

  return { armed: () => mounted.idle?.current, stop };
};

test("arms on the first idle callback after mount", () => {
  const idle = mountIdle();

  expect(idleCallbacks).toHaveLength(1);
  expect(idle.armed()).toBe(false);

  idleCallbacks[0]?.(IDLE_DEADLINE);
  flushSync();

  expect(idle.armed()).toBe(true);
  idle.stop();
});

test("requests its idle callback only once the gate opens", () => {
  const gate = $state({ open: false });
  const idle = mountIdle(() => gate.open);

  expect(idleCallbacks).toHaveLength(0);
  expect(idle.armed()).toBe(false);

  gate.open = true;
  flushSync();

  expect(idleCallbacks).toHaveLength(1);
  expect(idle.armed()).toBe(false);

  idleCallbacks[0]?.(IDLE_DEADLINE);
  flushSync();

  expect(idle.armed()).toBe(true);
  idle.stop();
});
