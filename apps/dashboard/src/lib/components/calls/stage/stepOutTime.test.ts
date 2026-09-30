import { describe, expect, it } from "vitest";
import { parseStepOutTime } from "./stepOutTime";

const NOW = new Date(2026, 8, 27, 14, 17, 0, 0).getTime();

const at = (hours: number, minutes = 0, dayOffset = 0) =>
  new Date(2026, 8, 27 + dayOffset, hours, minutes, 0, 0).getTime();

describe("parseStepOutTime", () => {
  it("reads nothing from an empty field", () => {
    expect(parseStepOutTime("   ", NOW)).toEqual({ status: "empty" });
  });

  it.each([
    ["back in 15", 15],
    ["in 15", 15],
    ["15", 15],
    ["for 20 min", 20],
    ["10 minutes", 10],
  ])("reads %s as minutes from now", (input, minutes) => {
    expect(parseStepOutTime(input, NOW)).toEqual({
      status: "ready",
      untilMs: NOW + minutes * 60_000,
    });
  });

  it("reads a bare hour after until as its next occurrence", () => {
    expect(parseStepOutTime("until 3", NOW)).toEqual({ status: "ready", untilMs: at(15) });
    expect(parseStepOutTime("till 16", NOW)).toEqual({ status: "ready", untilMs: at(16) });
  });

  it("reads a clock time through the natural language parser", () => {
    expect(parseStepOutTime("3:30pm", NOW)).toEqual({ status: "ready", untilMs: at(15, 30) });
    expect(parseStepOutTime("until 3:30pm", NOW)).toEqual({ status: "ready", untilMs: at(15, 30) });
  });

  it("refuses a time more than four hours away", () => {
    expect(parseStepOutTime("until 9", NOW)).toEqual({ status: "tooFar", untilMs: at(21) });
    expect(parseStepOutTime("in 300", NOW)).toMatchObject({ status: "tooFar" });
  });

  it("refuses a time that is not ahead of now", () => {
    expect(parseStepOutTime("in 0", NOW)).toEqual({ status: "past", untilMs: NOW });
  });

  it("says when it cannot read the text", () => {
    expect(parseStepOutTime("whenever", NOW)).toEqual({ status: "unparsed" });
  });
});
