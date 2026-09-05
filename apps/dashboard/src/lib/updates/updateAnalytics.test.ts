import type { AppUpdateProperties } from "./types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureCompletedUpdate, rememberPendingUpdate } from "./updateAnalytics";

const analyticsMock = vi.hoisted(() => ({
  capture: vi.fn(),
}));

vi.mock("$app/environment", () => ({ version: "build-new" }));
vi.mock("$lib/analytics", () => ({ analytics: analyticsMock }));

const PENDING_UPDATE_KEY = "reintersect:pending-app-update";

class FakeStorage implements Storage {
  #values = new Map<string, string>();

  clear() {
    this.#values.clear();
  }

  getItem(key: string) {
    return this.#values.get(key) ?? null;
  }

  key(index: number) {
    return [...this.#values.keys()][index] ?? null;
  }

  get length() {
    return this.#values.size;
  }

  removeItem(key: string) {
    this.#values.delete(key);
  }

  setItem(key: string, value: string) {
    this.#values.set(key, String(value));
  }
}

const sessionStorageMock = new FakeStorage();

const properties: AppUpdateProperties = {
  trigger: "navigation",
  severity: "soft",
  sw_waiting: true,
  kit_updated: false,
};

const writeMarker = (marker: {
  version: string;
  createdAt: number;
  properties: AppUpdateProperties;
}) => {
  sessionStorage.setItem(PENDING_UPDATE_KEY, JSON.stringify(marker));
};

beforeEach(() => {
  vi.stubGlobal("sessionStorage", sessionStorageMock);
  sessionStorage.clear();
  analyticsMock.capture.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("rememberPendingUpdate", () => {
  it("records the update marker for the navigation boundary", () => {
    rememberPendingUpdate(properties);

    const marker = JSON.parse(sessionStorage.getItem(PENDING_UPDATE_KEY) ?? "null");
    expect(marker).toMatchObject({ version: "build-new", properties });
    expect(marker.createdAt).toEqual(expect.any(Number));
  });

  it("swallows storage failures", () => {
    vi.spyOn(sessionStorageMock, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(() => rememberPendingUpdate(properties)).not.toThrow();
  });
});

describe("captureCompletedUpdate", () => {
  it("captures one applied event for a successful different-build bootstrap", () => {
    writeMarker({ version: "build-old", createdAt: Date.now(), properties });

    captureCompletedUpdate();
    captureCompletedUpdate();

    expect(analyticsMock.capture).toHaveBeenCalledExactlyOnceWith("app_update_applied", properties);
    expect(sessionStorage.getItem(PENDING_UPDATE_KEY)).toBeNull();
  });

  it.each([
    ["same version", { version: "build-new", createdAt: Date.now(), properties }],
    ["invalid marker", { version: "build-old", createdAt: Date.now(), properties: {} }],
    [
      "expired marker",
      { version: "build-old", createdAt: Date.now() - 10 * 60_000 - 1, properties },
    ],
  ])("does not capture an applied event for a %s", (_name, marker) => {
    writeMarker(marker as { version: string; createdAt: number; properties: AppUpdateProperties });

    expect(() => captureCompletedUpdate()).not.toThrow();

    expect(analyticsMock.capture).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PENDING_UPDATE_KEY)).toBeNull();
  });

  it("swallows storage read failures", () => {
    vi.spyOn(sessionStorageMock, "getItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(() => captureCompletedUpdate()).not.toThrow();
    expect(analyticsMock.capture).not.toHaveBeenCalled();
  });

  it("swallows analytics failures after consuming the marker", () => {
    writeMarker({ version: "build-old", createdAt: Date.now(), properties });
    analyticsMock.capture.mockImplementation(() => {
      throw new Error("analytics unavailable");
    });

    expect(() => captureCompletedUpdate()).not.toThrow();

    expect(sessionStorage.getItem(PENDING_UPDATE_KEY)).toBeNull();
  });
});
