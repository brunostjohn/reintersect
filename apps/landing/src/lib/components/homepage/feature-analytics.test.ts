import { afterEach, describe, expect, it, vi } from "vitest";
import { captureChapterReplayed, captureFeatureOpened } from "./feature-analytics";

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
