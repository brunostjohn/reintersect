import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { runFinishedState } from "#circleChat/status/runs";

describe("runFinishedState", () => {
  it("follows the run's declared outcome", () => {
    expect(runFinishedState({ failed: false, outcome: Option.some("complete") })).toEqual(
      Option.some("succeeded"),
    );
    expect(runFinishedState({ failed: false, outcome: Option.some("failed") })).toEqual(
      Option.some("failed"),
    );
  });

  it("fails a turn that broke, and waits on a turn that declared nothing", () => {
    expect(runFinishedState({ failed: true, outcome: Option.some("complete") })).toEqual(
      Option.some("failed"),
    );
    expect(runFinishedState({ failed: false, outcome: Option.none() })).toEqual(Option.none());
  });
});
