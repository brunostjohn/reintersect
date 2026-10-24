import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { ADA, KAI, MIRA, setBy, status, THEO } from "./primitiveStoryFixtures";
import {
  phaseLabel,
  showsLine,
  showsStatus,
  statusCauseLabel,
  statusChipLabel,
  statusSetterLabel,
} from "./statusLabel";

describe("showsLine", () => {
  it("shows a line only when it is worth showing and the conversation is engaged", () => {
    expect(showsLine({ lineShown: true, engaged: true })).toBe(true);
    expect(showsLine({ lineShown: false, engaged: true })).toBe(false);
    expect(showsLine({ lineShown: true, engaged: false })).toBe(false);
    expect(showsLine({ lineShown: false, engaged: false })).toBe(false);
  });
});

describe("showsStatus", () => {
  it("hides Discussing until the conversation is engaged", () => {
    expect(showsStatus(status({ phase: "discussing", engaged: false }))).toBe(false);
    expect(showsStatus(status({ phase: "discussing", engaged: true }))).toBe(true);
  });

  it("shows every other phase whether or not the conversation is engaged", () => {
    const others = LOOP_PHASES.filter((phase) => phase !== "discussing");

    expect(others.map((phase) => showsStatus(status({ phase, engaged: false })))).toStrictEqual(
      others.map(() => true),
    );
    expect(others.map((phase) => showsStatus(status({ phase, engaged: true })))).toStrictEqual(
      others.map(() => true),
    );
  });
});

describe("phaseLabel", () => {
  it("names every phase of the loop", () => {
    expect(LOOP_PHASES.map(phaseLabel)).toStrictEqual([
      "Discussing",
      "Waiting",
      "Agreed",
      "Decided",
      "Doing",
      "Done",
      "Quiet",
    ]);
  });
});

describe("statusChipLabel", () => {
  it("prefers a generated status label over the phase name", () => {
    expect(statusChipLabel(status({ phase: "doing", label: "In review" }))).toBe("In review");
  });

  it("names the one person a conversation is waiting on", () => {
    expect(statusChipLabel(status({ phase: "waiting", waitingOn: [KAI] }))).toBe("Waiting on Kai");
  });

  it("says you when the viewer is the one being waited on", () => {
    expect(statusChipLabel(status({ phase: "waiting", waitingOn: [THEO] }))).toBe("Waiting on you");
    expect(statusChipLabel(status({ phase: "waiting", waitingOn: [KAI, THEO, ADA] }))).toBe(
      "Waiting on you and 2 others",
    );
  });

  it("names the first person and counts the rest", () => {
    expect(statusChipLabel(status({ phase: "waiting", waitingOn: [KAI, MIRA] }))).toBe(
      "Waiting on Kai and 1 other",
    );
  });

  it("waits for an answer on a question to the room", () => {
    expect(statusChipLabel(status({ phase: "waiting", waitingOnRoom: true }))).toBe(
      "Waiting for an answer",
    );
  });

  it("reads plain Waiting when someone set it by hand without naming anyone", () => {
    expect(statusChipLabel(status({ phase: "waiting", setter: setBy(MIRA) }))).toBe("Waiting");
  });

  it("keeps a generated waiting status label over the answer label", () => {
    expect(statusChipLabel(status({ phase: "waiting", label: "Waiting on legal" }))).toBe(
      "Waiting on legal",
    );
  });
});

describe("statusSetterLabel", () => {
  it("says who set the status", () => {
    expect(statusSetterLabel({ kind: "machine", cause: null })).toBe("Set by Reintersect");
    expect(statusSetterLabel(setBy(MIRA))).toBe("Set by Mira");
    expect(statusSetterLabel(setBy(THEO))).toBe("Set by you");
  });
});

describe("statusCauseLabel", () => {
  it("says what made Reintersect change the status", () => {
    expect(statusCauseLabel({ kind: "machine", cause: "rules" })).toEqual(
      Option.some("Spotted in the messages"),
    );
    expect(statusCauseLabel({ kind: "machine", cause: "pull_request" })).toEqual(
      Option.some("A linked pull request changed"),
    );
    expect(statusCauseLabel({ kind: "machine", cause: "quiet_sweep" })).toEqual(
      Option.some("Nothing new for 5 days"),
    );
  });

  it("says nothing for a person or a change from before causes were recorded", () => {
    expect(statusCauseLabel(setBy(MIRA))).toEqual(Option.none());
    expect(statusCauseLabel({ kind: "machine", cause: null })).toEqual(Option.none());
  });
});
