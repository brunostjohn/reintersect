import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, Option } from "effect";
import {
  addPersonLine,
  addSteer,
  applyGuidancePlan,
  guidanceGates,
  NO_STEERING,
  passSteering,
} from "#evals/stories/longitudinal/steering";

const at = (day: number) => DateTime.unsafeMake(Date.UTC(2026, 6, day));

const steer = {
  kind: "edit" as const,
  gate: null,
  memberId: "m01",
  name: "Ana",
  blockId: Option.some("eval4"),
  region: Option.none<string>(),
  instruction: Option.none<string>(),
  before: Option.some("Work is on track."),
  after: Option.some("Work is paused."),
  at: at(10),
};

describe("longitudinal steering store", () => {
  it("shows a pass only the steers and lines of its own gates, newest first", () => {
    const leadership = circleStoryGate("c-leadership");
    const steering = addSteer(addSteer(addSteer(NO_STEERING, steer), { ...steer, at: at(12) }), {
      ...steer,
      gate: leadership,
      at: at(11),
    });

    const open = passSteering({ steering, gates: [], now: at(20) });
    const gated = passSteering({ steering, gates: [leadership], now: at(20) });

    expect(Array.map(open.edits, ({ at: when }) => DateTime.toEpochMillis(when))).toEqual([
      DateTime.toEpochMillis(at(12)),
      DateTime.toEpochMillis(at(10)),
    ]);
    expect(gated.edits).toHaveLength(3);
  });

  it("keeps steers made after the pass's date out of it", () => {
    const steering = addSteer(NO_STEERING, { ...steer, at: at(25) });

    expect(passSteering({ steering, gates: [], now: at(20) }).edits).toEqual([]);
  });

  it("turns deletions into deleted sentences the writer may not resurrect", () => {
    const steering = addSteer(NO_STEERING, { ...steer, after: Option.none() });

    expect(
      Array.map(
        passSteering({ steering, gates: [], now: at(20) }).deletedSentences,
        ({ text }) => text,
      ),
    ).toEqual(["Work is on track."]);
  });

  it("marks distilled steers and adds the plan's lines for that gate", () => {
    const steering = addPersonLine(addSteer(NO_STEERING, steer), {
      gate: null,
      kind: "instruction",
      text: "Keep Now short.",
      authorName: Option.some("Ana"),
      assertedAt: Option.none(),
      createdAt: at(9),
      updatedAt: at(9),
      steerIds: [],
    });
    const [guidance] = guidanceGates(steering);
    const next = applyGuidancePlan({
      steering,
      guidance,
      plan: {
        adds: [
          {
            kind: "fact",
            text: "Work is paused.",
            steerIds: ["steer-1"],
            assertedAt: Option.some(at(10)),
          },
        ],
        updates: [],
        retires: [],
        memoryFacts: [],
      },
      at: at(14),
    });

    expect(guidance.steers).toHaveLength(1);
    expect(Array.every(next.steers, ({ distilled }) => distilled)).toBe(true);
    expect(Array.map(next.lines, ({ text }) => text)).toEqual([
      "Keep Now short.",
      "Work is paused.",
    ]);
    expect(guidanceGates(next)).toEqual([]);
  });
});
