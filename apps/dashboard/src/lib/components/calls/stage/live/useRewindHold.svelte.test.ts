import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRewindHold } from "./useRewindHold.svelte";

const cleanups = new Set<() => void>();

const makeRewind = (initiallyEnabled = true) => {
  const state = $state({ enabled: initiallyEnabled });
  const onOpen = vi.fn();
  const holder: { rewind?: ReturnType<typeof useRewindHold> } = {};
  const cleanup = $effect.root(() => {
    holder.rewind = useRewindHold({ enabled: () => state.enabled, onOpen });
  });

  cleanups.add(cleanup);
  flushSync();

  if (!holder.rewind) throw new Error("Expected a rewind hold");

  return { rewind: holder.rewind, onOpen, state };
};

const key = (type: "keydown" | "keyup", init: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent(type, { key: "r", ...init }));

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
});

describe("useRewindHold", () => {
  it("opens once per hold of R", () => {
    const { rewind, onOpen } = makeRewind();

    key("keydown");
    key("keydown", { repeat: true });
    expect(rewind.held).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);

    key("keyup");
    expect(rewind.held).toBe(false);

    key("keydown");
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("never opens while unavailable", () => {
    const { rewind, onOpen } = makeRewind(false);

    key("keydown");

    expect(rewind.held).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("closes when it becomes unavailable mid-hold", () => {
    const { rewind, state } = makeRewind();

    key("keydown");
    state.enabled = false;
    flushSync();

    expect(rewind.held).toBe(false);
  });
});
