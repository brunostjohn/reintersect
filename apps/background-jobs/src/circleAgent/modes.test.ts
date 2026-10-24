import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { allowsWrite, circleAgentModeTraits, offersOutcome } from "./modes";

const TRIGGERS = [
  "explicit",
  "implicit",
  "checkBack",
  "runReport",
  "proactive",
  "overlap",
  "routine",
  "watch",
] as const satisfies ReadonlyArray<CircleAgentTrigger>;

const EVERY_TRIGGER_LISTED: [Exclude<CircleAgentTrigger, (typeof TRIGGERS)[number]>] extends [never]
  ? true
  : false = true;

const UNPROMPTED = ["proactive", "overlap", "routine", "watch"] as const;

const NEVER_UNPROMPTED = [
  "StartRun",
  "StartChat",
  "StartDecision",
  "ScheduleCall",
  "React",
] as const;

describe("circleAgentModeTraits", () => {
  it("gives every trigger a trait record", () => {
    expect(EVERY_TRIGGER_LISTED).toBe(true);
    expect(Array.map(TRIGGERS, (trigger) => circleAgentModeTraits(trigger).requester)).toEqual([
      "member",
      "member",
      "member",
      "member",
      "none",
      "none",
      "none",
      "none",
    ]);
  });

  it("keeps person-triggered turns as they were", () => {
    const explicit = circleAgentModeTraits("explicit");
    const implicit = circleAgentModeTraits("implicit");
    const checkBack = circleAgentModeTraits("checkBack");

    expect(explicit.outcomes).toEqual([
      "Reply",
      "React",
      "StartChat",
      "StartRun",
      "StartDecision",
      "ScheduleCall",
    ]);
    expect(offersOutcome(implicit, "StayQuiet")).toBe(true);
    expect(offersOutcome(explicit, "StayQuiet")).toBe(false);
    expect(checkBack.outcomes).toEqual(["Reply", "StayQuiet"]);
    expect(checkBack.source).toBe("checkBackPromise");
    expect(checkBack.connectionTools).toBe(false);
    expect(allowsWrite(checkBack, "checkBack")).toBe(false);
    expect(explicit.dmReach).toBe(true);
    expect(circleAgentModeTraits("implicit").dmReach).toBe(false);
    expect(checkBack.dmReach).toBe(false);
  });

  it("reports on a run with one reply, reads, notes and at most the starter mentioned", () => {
    const report = circleAgentModeTraits("runReport");

    expect(report).toMatchObject({
      requester: "member",
      source: "run",
      outcomes: ["Reply"],
      mentionCap: Option.some(1),
      connectionTools: true,
      connectionWriteLimit: 0,
      integrationTools: false,
      writes: ["note"],
      dmReach: false,
      typing: true,
      citationRequired: false,
    });
    expect(offersOutcome(report, "StayQuiet")).toBe(false);
    expect(allowsWrite(report, "steer")).toBe(false);
  });

  it("lets only mentions and follow-ups pass a message on to a run", () => {
    expect(
      Array.filter(TRIGGERS, (trigger) => allowsWrite(circleAgentModeTraits(trigger), "steer")),
    ).toEqual(["explicit", "implicit"]);
  });

  it("lets only mentions and follow-ups change a conversation's status", () => {
    expect(
      Array.filter(TRIGGERS, (trigger) => allowsWrite(circleAgentModeTraits(trigger), "status")),
    ).toEqual(["explicit", "implicit"]);
  });

  it.each(UNPROMPTED)("keeps a %s turn to notes, read-only connections and no DMs", (mode) => {
    const traits = circleAgentModeTraits(mode);

    expect(traits.requester).toBe("none");
    expect(traits.source).toBe("origin");
    expect(traits.writes).toEqual(["note"]);
    expect(traits.connectionWriteLimit).toBe(0);
    expect(traits.integrationTools).toBe(false);
    expect(traits.dmReach).toBe(false);
    expect(traits.typing).toBe(false);
    expect(Array.filter(NEVER_UNPROMPTED, (outcome) => offersOutcome(traits, outcome))).toEqual([]);
    expect(offersOutcome(traits, "StayQuiet")).toBe(true);
  });

  it("sets each unprompted lane's outcomes, mention cap and citation rule", () => {
    expect(circleAgentModeTraits("proactive")).toMatchObject({
      outcomes: ["Reply", "StayQuiet"],
      mentionCap: Option.some(2),
      citationRequired: false,
    });
    expect(circleAgentModeTraits("overlap")).toMatchObject({
      outcomes: ["OpenSharedConversation", "StayQuiet"],
      mentionCap: Option.some(3),
      citationRequired: true,
    });
    expect(circleAgentModeTraits("routine")).toMatchObject({
      outcomes: ["Reply", "StayQuiet"],
      mentionCap: Option.some(2),
      citationRequired: false,
    });
    expect(circleAgentModeTraits("watch")).toMatchObject({
      outcomes: ["Reply", "StayQuiet"],
      mentionCap: Option.some(2),
      citationRequired: true,
    });
  });
});
