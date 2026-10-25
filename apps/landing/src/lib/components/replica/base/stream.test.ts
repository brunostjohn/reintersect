import { describe, expect, it } from "vitest";
import {
  SETTLED_STREAM,
  STREAM_FADE_MS,
  streamSettled,
  streamTokens,
  tokenOpacity,
} from "./stream";

describe("streamTokens", () => {
  it("splits on whitespace and keeps each token's offset", () => {
    expect(streamTokens("On it.  Starting")).toEqual([
      { text: "On", offset: 0, space: false },
      { text: " ", offset: 2, space: true },
      { text: "it.", offset: 3, space: false },
      { text: "  ", offset: 6, space: true },
      { text: "Starting", offset: 8, space: false },
    ]);
  });
});

describe("tokenOpacity", () => {
  const stream = { elapsedMs: 600, durationMs: 1000 };

  it("hides a token that has not arrived yet", () => {
    expect(tokenOpacity(stream, 0.8)).toBe(0);
  });

  it("fades a token in over the dashboard's 500ms after it arrives", () => {
    expect(tokenOpacity(stream, 0.5)).toBeGreaterThan(0);
    expect(tokenOpacity(stream, 0.5)).toBeLessThan(1);
    expect(tokenOpacity({ ...stream, elapsedMs: 500 + STREAM_FADE_MS }, 0.5)).toBe(1);
  });
});

describe("streamSettled", () => {
  it("settles once the last token has finished fading", () => {
    expect(streamSettled({ elapsedMs: 1000 + STREAM_FADE_MS - 1, durationMs: 1000 })).toBe(false);
    expect(streamSettled({ elapsedMs: 1000 + STREAM_FADE_MS, durationMs: 1000 })).toBe(true);
    expect(streamSettled(SETTLED_STREAM)).toBe(true);
  });
});
