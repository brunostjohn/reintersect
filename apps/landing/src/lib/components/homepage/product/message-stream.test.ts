import { describe, expect, it } from "vitest";
import { AGENT_OPENING } from "./agent-fixtures";
import {
  MESSAGE_STREAM_OPACITY_MS,
  MESSAGE_STREAM_WORD_STEP_MS,
  messageStreamDuration,
  messageStreamOpacity,
  messageStreamTokens,
} from "./message-stream";

describe("message stream", () => {
  it("keeps whitespace as layout tokens", () => {
    expect(messageStreamTokens("One  project\nnow")).toEqual([
      { text: "One", wordIndex: 0 },
      { text: "  ", wordIndex: null },
      { text: "project", wordIndex: 1 },
      { text: "\n", wordIndex: null },
      { text: "now", wordIndex: 2 },
    ]);
  });

  it("starts every word on the same uniform step", () => {
    expect(messageStreamDuration("One two three")).toBe(
      2 * MESSAGE_STREAM_WORD_STEP_MS + MESSAGE_STREAM_OPACITY_MS,
    );
    expect(messageStreamDuration(AGENT_OPENING)).toBe(1650);
    expect(messageStreamDuration("")).toBe(0);
  });

  it("fades each word over 500ms with the CSS ease-in curve", () => {
    expect(messageStreamOpacity(0, 0)).toBe(0);
    expect(messageStreamOpacity(MESSAGE_STREAM_OPACITY_MS, 0)).toBe(1);
    expect(messageStreamOpacity(250, 0)).toBeCloseTo(0.315, 2);
    expect(messageStreamOpacity(MESSAGE_STREAM_WORD_STEP_MS, 1)).toBe(0);
    expect(messageStreamOpacity(MESSAGE_STREAM_WORD_STEP_MS + MESSAGE_STREAM_OPACITY_MS, 1)).toBe(
      1,
    );
  });
});
