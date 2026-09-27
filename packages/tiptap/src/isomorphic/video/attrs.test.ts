import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIDEO_ASPECT_RATIO,
  makeVideoMomentNode,
  parseAspectRatio,
  VideoAttrsSchema,
  VideoMomentAttrsSchema,
  videoMomentLabel,
  videoMomentText,
  videoText,
} from "./attrs.ts";

const video = {
  id: "upload-1",
  title: "Launch walkthrough",
  size: 1_048_576,
  type: "video/mp4",
  durationMs: 83_000,
  aspectRatio: "16:9",
};

const moment = { assetId: "upload-1", timeMs: 83_000, label: "the pricing slide" };

describe("VideoAttrsSchema", () => {
  it("accepts a complete video and one whose metadata is still unknown", () => {
    expect(Schema.is(VideoAttrsSchema)(video)).toBe(true);
    expect(Schema.is(VideoAttrsSchema)({ ...video, durationMs: null, aspectRatio: null })).toBe(
      true,
    );
  });

  it.each([
    ["an empty id", { ...video, id: "" }],
    ["an overlong title", { ...video, title: "x".repeat(513) }],
    ["a negative size", { ...video, size: -1 }],
    ["a fractional size", { ...video, size: 1.5 }],
    ["a non-video mime type", { ...video, type: "image/png" }],
    ["a negative duration", { ...video, durationMs: -1 }],
    ["a fractional duration", { ...video, durationMs: 1.5 }],
    ["a decimal aspect ratio", { ...video, aspectRatio: "1.78" }],
    ["a missing aspect ratio term", { ...video, aspectRatio: "16:" }],
  ])("rejects %s", (_, attrs) => {
    expect(Schema.is(VideoAttrsSchema)(attrs)).toBe(false);
  });
});

describe("VideoMomentAttrsSchema", () => {
  it("accepts the first and last moment of a day-long video", () => {
    expect(Schema.is(VideoMomentAttrsSchema)({ ...moment, timeMs: 0 })).toBe(true);
    expect(Schema.is(VideoMomentAttrsSchema)({ ...moment, timeMs: 86_400_000 })).toBe(true);
  });

  it.each([
    ["an empty asset id", { ...moment, assetId: "" }],
    ["a negative time", { ...moment, timeMs: -1 }],
    ["a time past a day", { ...moment, timeMs: 86_400_001 }],
    ["a fractional time", { ...moment, timeMs: 1.5 }],
    ["an overlong label", { ...moment, label: "x".repeat(201) }],
  ])("rejects %s", (_, attrs) => {
    expect(Schema.is(VideoMomentAttrsSchema)(attrs)).toBe(false);
  });
});

describe("video text", () => {
  it("adds the duration only when it is known", () => {
    expect(videoText(video)).toBe("▶ Launch walkthrough (1:23)");
    expect(videoText({ ...video, durationMs: null })).toBe("▶ Launch walkthrough");
  });

  it("writes a moment as its timestamp and label", () => {
    expect(videoMomentText(moment)).toBe("▶ 1:23 the pricing slide");
    expect(videoMomentText({ ...moment, timeMs: 3_723_000 })).toBe("▶ 1:02:03 the pricing slide");
  });
});

describe("videoMomentLabel", () => {
  it("drops a trailing file extension and surrounding whitespace", () => {
    expect(videoMomentLabel("qa-demo.mp4")).toBe("qa-demo");
    expect(videoMomentLabel("  Launch walkthrough.webm ")).toBe("Launch walkthrough");
    expect(videoMomentLabel("clip.final.MOV")).toBe("clip.final");
  });

  it("keeps titles without a short alphanumeric extension", () => {
    expect(videoMomentLabel("Launch walkthrough")).toBe("Launch walkthrough");
    expect(videoMomentLabel("notes.v")).toBe("notes.v");
    expect(videoMomentLabel("archive.backup01")).toBe("archive.backup01");
    expect(videoMomentLabel("Version 2.0")).toBe("Version 2.0");
  });

  it("keeps the title when the extension is all there is", () => {
    expect(videoMomentLabel(".mp4")).toBe(".mp4");
    expect(videoMomentLabel("")).toBe("");
  });
});

describe("parseAspectRatio", () => {
  it("reads a width:height ratio", () => {
    expect(parseAspectRatio("16:9")).toBe(16 / 9);
    expect(parseAspectRatio("9:16")).toBe(9 / 16);
  });

  it.each([null, "", "wide", "0:9", "16:0"])("falls back to 16:9 for %s", (value) => {
    expect(parseAspectRatio(value)).toBe(DEFAULT_VIDEO_ASPECT_RATIO);
  });
});

describe("makeVideoMomentNode", () => {
  it("builds a validated videoMoment node", () => {
    expect(makeVideoMomentNode(moment)).toEqual({ type: "videoMoment", attrs: moment });
    expect(() => makeVideoMomentNode({ ...moment, timeMs: -1 })).toThrow();
  });
});
