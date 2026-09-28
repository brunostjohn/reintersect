import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { decisionDraftStageLabel, isDecisionDrafting } from "./decisionRunStages";

describe("decisionDraftStageLabel", () => {
  it.each([
    ["queued", m.circles_decision_stage_gathering()],
    ["gathering", m.circles_decision_stage_gathering()],
    ["extracting", m.circles_decision_stage_extracting()],
    ["composing", m.circles_decision_stage_composing()],
    ["publishing", m.circles_agent_decision_block_stage_publishing()],
  ] as const)("labels %s as %j", (status, label) => {
    expect(decisionDraftStageLabel(status)).toEqual(Option.some(label));
  });

  it.each(["published", "insufficient", "failed", "superseded"] as const)(
    "has no stage for %s",
    (status) => {
      expect(Option.isNone(decisionDraftStageLabel(status))).toBe(true);
    },
  );
});

describe("isDecisionDrafting", () => {
  it.each([
    ["queued", true],
    ["gathering", true],
    ["extracting", true],
    ["composing", true],
    ["publishing", true],
    ["published", false],
    ["insufficient", false],
    ["failed", false],
    ["superseded", false],
  ] as const)("treats %s as drafting: %s", (status, drafting) => {
    expect(isDecisionDrafting(status)).toBe(drafting);
  });
});
