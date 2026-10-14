import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnlinePresence } from "./onlinePresence.svelte";

const AN_HOUR = 60 * 60_000;

const makePresence = () => {
  const away = $state({ current: false });
  const onOnlineChange = vi.fn();
  const presence = new OnlinePresence(onOnlineChange, away);

  return { away, onOnlineChange, presence };
};

const hideTab = () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("OnlinePresence", () => {
  it("stays offline until tracking starts", () => {
    const { onOnlineChange, presence } = makePresence();

    expect(presence.online).toBe(false);
    expect(presence.idle).toBe(false);
    expect(onOnlineChange).not.toHaveBeenCalled();
  });

  it("stays online while tracked, however long the tab is hidden", () => {
    const { onOnlineChange, presence } = makePresence();
    const stop = presence.track();

    hideTab();
    vi.advanceTimersByTime(AN_HOUR);

    expect(presence.online).toBe(true);
    expect(onOnlineChange).toHaveBeenCalledTimes(1);

    stop();
  });

  it("reports idle while away and online again on return", () => {
    const { away, presence } = makePresence();
    const stop = presence.track();

    away.current = true;
    expect(presence.idle).toBe(true);

    away.current = false;
    expect(presence.idle).toBe(false);

    stop();
  });

  it("never reports idle without tracking", () => {
    const { away, presence } = makePresence();

    away.current = true;

    expect(presence.idle).toBe(false);
  });

  it("applies snapshots and changes, idleness included, then forgets everyone offline", () => {
    const { presence } = makePresence();
    const stop = presence.track();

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

    stop();

    expect(presence.isOnline("ada")).toBe(false);

    presence.apply({ kind: "onlineSnapshot", memberIds: ["grace"] });

    expect(presence.isOnline("grace")).toBe(false);
  });

  it("goes offline when tracking stops", () => {
    const { onOnlineChange, presence } = makePresence();
    const stop = presence.track();

    stop();

    expect(presence.online).toBe(false);
    expect(onOnlineChange).toHaveBeenCalledTimes(2);
  });
});
