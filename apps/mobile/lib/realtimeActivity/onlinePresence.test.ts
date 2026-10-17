/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { OnlinePresence } from "./onlinePresence";

const TEN_MINUTES = 10 * 60_000;

const makePresence = () => {
  const onIdleChange = jest.fn();
  const presence = new OnlinePresence(onIdleChange);

  return { onIdleChange, presence };
};

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("OnlinePresence", () => {
  it("stays offline until it goes online", () => {
    const { presence } = makePresence();

    expect(presence.online).toBe(false);
    expect(presence.idle).toBe(false);

    presence.dispose();
  });

  it("reports idle after ten minutes without activity and active again on the next touch", () => {
    const { onIdleChange, presence } = makePresence();
    presence.setOnline(true);

    jest.advanceTimersByTime(TEN_MINUTES - 1);
    expect(presence.idle).toBe(false);

    jest.advanceTimersByTime(1);
    expect(presence.idle).toBe(true);
    expect(onIdleChange).toHaveBeenCalledTimes(1);

    presence.markActivity();
    expect(presence.idle).toBe(false);
    expect(onIdleChange).toHaveBeenCalledTimes(2);

    presence.dispose();
  });

  it("pushes idleness back by ten minutes from the latest touch", () => {
    const { presence } = makePresence();
    presence.setOnline(true);

    jest.advanceTimersByTime(TEN_MINUTES - 1000);
    presence.markActivity();
    jest.advanceTimersByTime(TEN_MINUTES - 1000);
    expect(presence.idle).toBe(false);

    jest.advanceTimersByTime(1000);
    expect(presence.idle).toBe(true);

    presence.dispose();
  });

  it("never reports idle while offline", () => {
    const { onIdleChange, presence } = makePresence();

    jest.advanceTimersByTime(TEN_MINUTES);

    expect(presence.idle).toBe(false);
    expect(onIdleChange).not.toHaveBeenCalled();

    presence.dispose();
  });

  it("applies snapshots and changes, idleness included, then forgets everyone offline", () => {
    const { presence } = makePresence();
    presence.setOnline(true);

    presence.apply({
      kind: "onlineSnapshot",
      memberIds: ["ada", "grace"],
      idleMemberIds: ["grace"],
    });

    expect(presence.isOnline("ada")).toBe(true);
    expect(presence.isIdle("ada")).toBe(false);
    expect(presence.isIdle("grace")).toBe(true);

    presence.apply({
      kind: "onlineChanged",
      onlineMemberIds: ["alan"],
      offlineMemberIds: ["ada"],
      idleMemberIds: ["alan"],
      activeMemberIds: ["grace"],
    });

    expect(presence.isOnline("ada")).toBe(false);
    expect(presence.isIdle("grace")).toBe(false);
    expect(presence.isOnline("alan")).toBe(true);
    expect(presence.isIdle("alan")).toBe(true);

    presence.apply({ kind: "onlineChanged", onlineMemberIds: [], offlineMemberIds: ["alan"] });
    presence.apply({ kind: "onlineChanged", onlineMemberIds: ["alan"], offlineMemberIds: [] });

    expect(presence.isIdle("alan")).toBe(false);

    presence.apply({ kind: "onlineSnapshot", memberIds: ["ada"] });

    expect(presence.isOnline("ada")).toBe(true);
    expect(presence.isOnline("grace")).toBe(false);
    expect(presence.isIdle("grace")).toBe(false);

    presence.setOnline(false);

    expect(presence.isOnline("ada")).toBe(false);

    presence.apply({ kind: "onlineSnapshot", memberIds: ["grace"] });

    expect(presence.isOnline("grace")).toBe(false);

    presence.dispose();
  });

  it("notifies subscribers of every change and stops after unsubscribing", () => {
    const { presence } = makePresence();
    const listener = jest.fn();
    const unsubscribe = presence.subscribe(listener);

    presence.setOnline(true);
    presence.setOnline(true);
    presence.apply({ kind: "onlineSnapshot", memberIds: ["ada"] });
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    presence.setOnline(false);
    expect(listener).toHaveBeenCalledTimes(2);

    presence.dispose();
  });
});
