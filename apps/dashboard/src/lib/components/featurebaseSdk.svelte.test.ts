import Featurebase, {
  __primeResolverForTests,
  __resetForTests,
  clearConfig,
  getWidgetDefaults,
  shutdown,
} from "featurebase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const APP_ID = "featurebase-app-id";
const SHUTDOWN_GRACE_MS = 250;

let sdkCall = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  __resetForTests();
  __primeResolverForTests(APP_ID, {
    modules: { support: true },
    slug: "reintersect",
  });
  sdkCall = vi.fn();
  vi.stubGlobal("Featurebase", sdkCall);
});

afterEach(() => {
  __resetForTests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.getElementById("featurebase-sdk")?.remove();
});

describe("featurebase-js auth lifecycle", () => {
  it("re-identifies a new login that starts during the shutdown grace period", () => {
    Featurebase({ appId: APP_ID, featurebaseJwt: "user-a-token" });

    shutdown();
    clearConfig();
    Featurebase({ appId: APP_ID, featurebaseJwt: "user-b-token" });
    vi.advanceTimersByTime(SHUTDOWN_GRACE_MS);

    expect(sdkCall).toHaveBeenNthCalledWith(
      1,
      "boot",
      expect.objectContaining({ featurebaseJwt: "user-a-token" }),
      expect.any(Function),
    );
    expect(sdkCall).toHaveBeenNthCalledWith(
      2,
      "identify",
      expect.objectContaining({ featurebaseJwt: "user-b-token" }),
    );
    expect(sdkCall).toHaveBeenCalledTimes(2);
    expect(getWidgetDefaults()).toEqual({ featurebaseJwt: "user-b-token" });
  });

  it("boots a new login after the previous shutdown completes", () => {
    Featurebase({ appId: APP_ID, featurebaseJwt: "user-a-token" });

    shutdown();
    clearConfig();
    vi.advanceTimersByTime(SHUTDOWN_GRACE_MS);
    Featurebase({ appId: APP_ID, featurebaseJwt: "user-b-token" });

    expect(sdkCall).toHaveBeenNthCalledWith(2, "shutdown");
    expect(sdkCall).toHaveBeenNthCalledWith(
      3,
      "boot",
      expect.objectContaining({ featurebaseJwt: "user-b-token" }),
      expect.any(Function),
    );
    expect(getWidgetDefaults()).toEqual({ featurebaseJwt: "user-b-token" });
  });
});
