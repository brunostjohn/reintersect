import { getDocumentVisibilityWatcher } from "@reintersect/database/zero/internals";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const HIDDEN_TIMEOUT_MS = 1000;

describe("Zero document visibility wake-up", () => {
  const controllers: AbortController[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    for (const controller of controllers) controller.abort();
    controllers.length = 0;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const createWatcher = () => {
    const controller = new AbortController();
    controllers.push(controller);

    return getDocumentVisibilityWatcher(document, HIDDEN_TIMEOUT_MS, controller.signal);
  };

  it("wakes a hidden client and restarts its hidden timeout", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const watcher = createWatcher();
    const visible = watcher.waitForVisible();

    watcher.wakeUp();
    await visible;

    expect(watcher.visibilityState).toBe("visible");
    await vi.advanceTimersByTimeAsync(HIDDEN_TIMEOUT_MS - 1);
    expect(watcher.visibilityState).toBe("visible");
    await vi.advanceTimersByTimeAsync(1);
    expect(watcher.visibilityState).toBe("hidden");
  });

  it("keeps the current hidden period alive when requested", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const watcher = createWatcher();

    watcher.wakeUp();
    watcher.wakeUp({ keepAlive: true });
    await vi.advanceTimersByTimeAsync(HIDDEN_TIMEOUT_MS * 2);

    expect(watcher.visibilityState).toBe("visible");

    watcher.wakeUp();
    await vi.advanceTimersByTimeAsync(HIDDEN_TIMEOUT_MS);
    expect(watcher.visibilityState).toBe("hidden");
  });

  it("restores normal sleeping after a real visibility cycle", async () => {
    const visibilityState = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const watcher = createWatcher();

    watcher.wakeUp({ keepAlive: true });
    visibilityState.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    visibilityState.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));

    await vi.advanceTimersByTimeAsync(HIDDEN_TIMEOUT_MS);
    expect(watcher.visibilityState).toBe("hidden");
  });

  it("does not let a stale wake-up timer hide a visible document", async () => {
    const visibilityState = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const watcher = createWatcher();

    watcher.wakeUp();
    visibilityState.mockReturnValue("visible");
    await vi.advanceTimersByTimeAsync(HIDDEN_TIMEOUT_MS);

    expect(watcher.visibilityState).toBe("visible");
  });
});
