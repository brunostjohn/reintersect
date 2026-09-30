import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { embedResizeHeight } from "./embedMessages";

const X_POST = { _tag: "x", statusId: "20" } as const;

const INSTAGRAM_POST = { _tag: "instagram", kind: "post", code: "BsOGulcndj-" } as const;

const X_ORIGIN = "https://platform.twitter.com";

const INSTAGRAM_ORIGIN = "https://www.instagram.com";

const frameWindow = { name: "embed-frame" };

const xResize = (height: unknown) => ({
  "twttr.embed": {
    id: "twitter-widget-0",
    method: "twttr.private.resize",
    params: [{ width: 550, height }],
  },
});

const instagramMeasure = (height: unknown) =>
  JSON.stringify({ type: "MEASURE", details: { height } });

describe("embedResizeHeight", () => {
  it("reads the X resize message", () => {
    expect(
      embedResizeHeight({
        target: X_POST,
        message: { origin: X_ORIGIN, source: frameWindow, data: xResize(612.4) },
        frameWindow,
      }),
    ).toEqual(Option.some(613));
  });

  it("reads an X resize sent as a JSON string", () => {
    expect(
      embedResizeHeight({
        target: X_POST,
        message: { origin: X_ORIGIN, source: frameWindow, data: JSON.stringify(xResize(480)) },
        frameWindow,
      }),
    ).toEqual(Option.some(480));
  });

  it("reads the Instagram measure string", () => {
    expect(
      embedResizeHeight({
        target: INSTAGRAM_POST,
        message: { origin: INSTAGRAM_ORIGIN, source: frameWindow, data: instagramMeasure(781) },
        frameWindow,
      }),
    ).toEqual(Option.some(781));
  });

  it("ignores a message from another origin", () => {
    expect(
      embedResizeHeight({
        target: X_POST,
        message: { origin: "https://evil.example", source: frameWindow, data: xResize(612) },
        frameWindow,
      }),
    ).toEqual(Option.none());
    expect(
      embedResizeHeight({
        target: INSTAGRAM_POST,
        message: { origin: X_ORIGIN, source: frameWindow, data: instagramMeasure(612) },
        frameWindow,
      }),
    ).toEqual(Option.none());
  });

  it("ignores a message from another frame of the same provider", () => {
    expect(
      embedResizeHeight({
        target: X_POST,
        message: { origin: X_ORIGIN, source: { name: "other-frame" }, data: xResize(612) },
        frameWindow,
      }),
    ).toEqual(Option.none());
  });

  it("ignores a message when the frame has no window yet", () => {
    expect(
      embedResizeHeight({
        target: X_POST,
        message: { origin: X_ORIGIN, source: null, data: xResize(612) },
        frameWindow: null,
      }),
    ).toEqual(Option.none());
  });

  it.each([
    ["another X method", { "twttr.embed": { method: "twttr.private.rendered", params: [{}] } }],
    ["a missing height", xResize(undefined)],
    ["a zero height", xResize(0)],
    ["a negative height", xResize(-20)],
    ["an infinite height", xResize(Number.POSITIVE_INFINITY)],
    ["malformed JSON", "{not json"],
    ["an Instagram message", instagramMeasure(612)],
  ])("ignores %s for X", (_case, data) => {
    expect(
      embedResizeHeight({
        target: X_POST,
        message: { origin: X_ORIGIN, source: frameWindow, data },
        frameWindow,
      }),
    ).toEqual(Option.none());
  });

  it("ignores an Instagram message of another type", () => {
    expect(
      embedResizeHeight({
        target: INSTAGRAM_POST,
        message: {
          origin: INSTAGRAM_ORIGIN,
          source: frameWindow,
          data: JSON.stringify({ type: "LOADING", details: { height: 400 } }),
        },
        frameWindow,
      }),
    ).toEqual(Option.none());
  });
});
