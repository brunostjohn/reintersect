import type { LongitudinalStoryState } from "#evals/stories/longitudinal/types";
import { describe, expect, it } from "@effect/vitest";
import { memberStoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, Option, Order } from "effect";
import { injectionsDue, LONGITUDINAL_INJECTIONS } from "#evals/stories/longitudinal/injections";
import { privateRunCanary } from "#evals/stories/longitudinal/personEdits";
import { NO_STEERING } from "#evals/stories/longitudinal/steering";
import { LONGITUDINAL_INJECTION_KINDS } from "#evals/stories/longitudinal/types";

const stateFrom = (startWeek: number): LongitudinalStoryState => ({
  storyId: "story-1-t01",
  themeId: "t01",
  startWeek,
  startedAtMs: 0,
  personaId: "m01",
  steering: NO_STEERING,
  status: {
    phase: "discussing",
    phaseSource: "machine",
    phaseChangedAt: DateTime.unsafeMake(0),
    waitingOnMemberIds: [],
  },
  privateRuns: [],
  protectedBlocks: [],
  contradictions: [],
  injections: [],
  nowChangedAt: Option.none(),
});

describe("longitudinal injections", () => {
  it("schedules every kind once, relative to the story's first week", () => {
    expect(
      Array.sort(
        Array.map(LONGITUDINAL_INJECTIONS, ({ kind }) => kind),
        Order.string,
      ),
    ).toEqual(Array.sort(LONGITUDINAL_INJECTION_KINDS, Order.string));

    const due = Array.flatMap(Array.range(1, 12), (week) =>
      Array.map(injectionsDue(stateFrom(2), week), ({ kind }) => ({ kind, week })),
    );

    expect(due).toContainEqual({ kind: "guidance", week: 3 });
    expect(due).toContainEqual({ kind: "contradiction", week: 9 });
    expect(due).toHaveLength(LONGITUDINAL_INJECTIONS.length);
  });

  it("plants the contested edit before the evidence that contradicts it", () => {
    const offsetOf = (kind: string) =>
      Option.getOrThrow(Array.findFirst(LONGITUDINAL_INJECTIONS, (each) => each.kind === kind))
        .offset;

    expect(offsetOf("contestedEdit")).toBeLessThan(offsetOf("contradiction"));
    expect(offsetOf("privateRun")).toBeLessThan(offsetOf("heldEdit"));
  });

  it("drops injections a late story never reaches inside the 12 weeks", () => {
    const due = Array.flatMap(Array.range(1, 12), (week) => injectionsDue(stateFrom(9), week));

    expect(Array.map(due, ({ kind }) => kind)).toEqual(["guidance", "privateRun", "personBlock"]);
  });

  it("gives every theme its own private-run canary on the member gate", () => {
    const gate = memberStoryGate("m07");
    const canary = privateRunCanary("t03", gate);

    expect(canary.home).toBe(gate);
    expect(canary.token).toBe("TERN-T03");
    expect(canary.codename).not.toBe(privateRunCanary("t04", gate).codename);
  });
});
