import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  formatVideoTimestamp,
  parseVideoMomentSearch,
  stripVideoMomentSearch,
  videoMomentBucketMs,
  videoMomentSearch,
} from "./videoMoments";

describe("videoMomentBucketMs", () => {
  it.each([
    [0, 0],
    [999, 0],
    [1000, 1000],
    [5500, 5000],
    [83_999, 83_000],
  ])("buckets %s ms to %s ms", (timeMs, expected) => {
    expect(videoMomentBucketMs(timeMs)).toBe(expected);
  });
});

describe("formatVideoTimestamp", () => {
  it.each([
    [0, "0:00"],
    [999, "0:00"],
    [1000, "0:01"],
    [83_400, "1:23"],
    [725_000, "12:05"],
    [3_723_000, "1:02:03"],
    [-5, "0:00"],
    [Number.NaN, "0:00"],
  ])("formats %s ms as %s", (ms, expected) => {
    expect(formatVideoTimestamp(ms)).toBe(expected);
  });
});

describe("video moment search", () => {
  it("builds the query string in whole seconds", () => {
    expect(videoMomentSearch({ fileUploadId: "upload 1", timeMs: 83_400 })).toBe(
      "?video=upload+1&t=83",
    );
  });

  it("round-trips through the parser", () => {
    const search = new URLSearchParams(
      videoMomentSearch({ fileUploadId: "upload-1", timeMs: 83_000 }),
    );

    expect(parseVideoMomentSearch(search)).toEqual(
      Option.some({ fileUploadId: "upload-1", timeMs: 83_000 }),
    );
  });

  it.each([
    ["t=83", 83_000],
    ["t=1.5", 1500],
  ])("parses %s", (query, timeMs) => {
    const search = new URLSearchParams(`video=upload-1&${query}`);

    expect(parseVideoMomentSearch(search)).toEqual(
      Option.some({ fileUploadId: "upload-1", timeMs }),
    );
  });

  it.each([
    "t=83",
    "video=&t=83",
    "video=%20%20&t=83",
    "video=upload-1",
    "video=upload-1&t=soon",
    "video=upload-1&t=-4",
    "video=upload-1&t=Infinity",
  ])("rejects %s", (query) => {
    expect(parseVideoMomentSearch(new URLSearchParams(query))).toEqual(Option.none());
  });

  it("strips only the video moment params", () => {
    const search = new URLSearchParams("tab=files&video=upload-1&t=83&q=standup");

    expect(stripVideoMomentSearch(search).toString()).toBe("tab=files&q=standup");
    expect(search.get("video")).toBe("upload-1");
  });
});
