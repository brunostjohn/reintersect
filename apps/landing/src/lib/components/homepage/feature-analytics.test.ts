import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureChapterReplayed,
  captureFeatureOpened,
  captureOrnamentTouched,
  createOrnamentCapture,
} from "./feature-analytics";

const analytics = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("$lib/analytics", () => analytics);

afterEach(() => vi.resetAllMocks());

describe("feature discovery analytics", () => {
  it("captures only the typed feature, section and surface identifiers", () => {
    captureFeatureOpened({ feature_id: "citations", section_id: "remember", surface: "drawer" });
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("landing_feature_opened", {
      feature_id: "citations",
      section_id: "remember",
      surface: "drawer",
    });
  });

  it("does not throw when analytics delivery fails", () => {
    analytics.capture.mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(() =>
      captureFeatureOpened({
        feature_id: "sdk",
        section_id: "supporting",
        surface: "dialog",
      }),
    ).not.toThrow();
  });
});

describe("chapter replay analytics", () => {
  it("captures only the chapter the visitor replayed", () => {
    captureChapterReplayed({ chapter_id: "discuss" });
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("landing_chapter_replayed", {
      chapter_id: "discuss",
    });
  });

  it("does not throw when analytics delivery fails", () => {
    analytics.capture.mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(() => captureChapterReplayed({ chapter_id: "remember" })).not.toThrow();
  });
});

describe("ornament analytics", () => {
  it("captures the surface, gesture and pointer type as closed values", () => {
    captureOrnamentTouched({ surface: "wordmark", gesture: "drag", pointer_type: "touch" });
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("landing_ornament_touched", {
      surface: "wordmark",
      gesture: "drag",
      pointer_type: "touch",
    });
  });

  it("captures each gesture at most once per surface", () => {
    const record = createOrnamentCapture("sculpture");
    record({ gesture: "tap", pointer: "touch" });
    record({ gesture: "tap", pointer: "pen" });
    record({ gesture: "hover", pointer: "mouse" });
    record({ gesture: "hover", pointer: "mouse" });
    expect(analytics.capture).toHaveBeenCalledTimes(2);
    expect(analytics.capture).toHaveBeenNthCalledWith(1, "landing_ornament_touched", {
      surface: "sculpture",
      gesture: "tap",
      pointer_type: "touch",
    });
    expect(analytics.capture).toHaveBeenNthCalledWith(2, "landing_ornament_touched", {
      surface: "sculpture",
      gesture: "hover",
      pointer_type: "mouse",
    });
  });

  it("does not throw when analytics delivery fails", () => {
    analytics.capture.mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(() =>
      createOrnamentCapture("portrait")({ gesture: "drag", pointer: "touch" }),
    ).not.toThrow();
  });
});
