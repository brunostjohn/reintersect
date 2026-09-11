import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ capture: vi.fn(), identify: vi.fn() }));
const posthog = vi.hoisted(() => ({ init: vi.fn(() => client) }));

vi.mock("posthog-js", () => ({ default: posthog }));

const OPTIONS = {
  token: "phc_test",
  apiHost: "https://n.example.com",
  uiHost: "https://eu.example.com",
  defaults: "2026-01-30" as const,
};

const loadModule = () => import("./index");

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("analytics facade", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    Object.defineProperty(document, "readyState", { configurable: true, value: "complete" });
    Object.defineProperty(window, "requestIdleCallback", {
      configurable: true,
      value: (run: () => void) => {
        window.setTimeout(run, 0);
        return 1;
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("replays queued calls in order once PostHog has loaded", async () => {
    const analytics = await loadModule();
    analytics.identify("person@example.com");
    analytics.capture("landing_error_viewed", { status: 404 });
    expect(posthog.init).not.toHaveBeenCalled();

    analytics.startAnalytics(OPTIONS);
    await vi.runAllTimersAsync();
    await flush();

    expect(posthog.init).toHaveBeenCalledExactlyOnceWith("phc_test", {
      api_host: "https://n.example.com",
      ui_host: "https://eu.example.com",
      defaults: "2026-01-30",
      session_recording: { blockSelector: ".product-replica" },
    });
    expect(client.identify).toHaveBeenCalledExactlyOnceWith("person@example.com");
    expect(client.capture).toHaveBeenCalledExactlyOnceWith("landing_error_viewed", { status: 404 });
    expect(client.identify.mock.invocationCallOrder[0]).toBeLessThan(
      client.capture.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("forwards calls directly once ready", async () => {
    const analytics = await loadModule();
    analytics.startAnalytics(OPTIONS);
    await vi.runAllTimersAsync();
    await flush();

    analytics.capture("landing_chapter_replayed", { chapter_id: "discuss" });

    expect(client.capture).toHaveBeenCalledExactlyOnceWith("landing_chapter_replayed", {
      chapter_id: "discuss",
    });
  });

  it("waits for the load event before importing PostHog", async () => {
    Object.defineProperty(document, "readyState", { configurable: true, value: "loading" });
    const analytics = await loadModule();
    analytics.startAnalytics(OPTIONS);
    await vi.runAllTimersAsync();

    expect(posthog.init).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));
    await vi.runAllTimersAsync();
    await flush();

    expect(posthog.init).toHaveBeenCalledTimes(1);
  });

  it("initialises PostHog once even when started twice", async () => {
    const analytics = await loadModule();
    analytics.startAnalytics(OPTIONS);
    analytics.startAnalytics(OPTIONS);
    await vi.runAllTimersAsync();
    await flush();

    expect(posthog.init).toHaveBeenCalledTimes(1);
  });

  it("drops the queue and never throws when PostHog fails to initialise", async () => {
    posthog.init.mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    const analytics = await loadModule();
    analytics.capture("landing_error_viewed", { status: 500 });
    analytics.startAnalytics(OPTIONS);
    await vi.runAllTimersAsync();
    await flush();

    expect(() => analytics.capture("landing_error_viewed", { status: 500 })).not.toThrow();
    expect(client.capture).not.toHaveBeenCalled();
  });

  it("swallows client errors after load", async () => {
    client.capture.mockImplementationOnce(() => {
      throw new Error("offline");
    });
    const analytics = await loadModule();
    analytics.startAnalytics(OPTIONS);
    await vi.runAllTimersAsync();
    await flush();

    expect(() => analytics.capture("landing_error_viewed", { status: 500 })).not.toThrow();
  });
});
