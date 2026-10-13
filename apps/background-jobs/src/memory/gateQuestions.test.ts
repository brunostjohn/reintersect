import { describe, expect, it } from "@effect/vitest";
import { MemorySourceKindLiteral } from "@reintersect/agent-memory";
import { Array, Record } from "effect";
import {
  memoryGateExtracts,
  memoryGateQuestions,
  memoryGateThreshold,
} from "#memory/gateQuestions";

describe("memoryGateQuestions", () => {
  it("asks about the repository and the person's standing instructions in a coding session", () => {
    const questions = memoryGateQuestions({
      personalExtraction: false,
      sourceKind: "coding_session",
    });

    expect(Record.keys(questions)).toStrictEqual(["repository", "person"]);
  });

  it("asks one work question of every other source and adds the personal one only when allowed", () => {
    const shared = Array.map(
      ["agent_chat", "circle_conversation", "connector", "call_transcript"] as const,
      (sourceKind) => Record.keys(memoryGateQuestions({ personalExtraction: false, sourceKind })),
    );
    const personal = memoryGateQuestions({ personalExtraction: true, sourceKind: "agent_chat" });

    expect(shared).toStrictEqual([["work"], ["work"], ["work"], ["work"]]);
    expect(Record.keys(personal)).toStrictEqual(["work", "personal"]);
    expect(Array.map(Record.values(personal), ({ type }) => type)).toStrictEqual(["noul", "noul"]);
  });
});

describe("memoryGateThreshold", () => {
  it("gives every source kind a probability threshold", () => {
    const thresholds = Array.map(MemorySourceKindLiteral.literals, memoryGateThreshold);

    expect(Array.every(thresholds, (threshold) => threshold > 0 && threshold < 1)).toBe(true);
  });
});

describe("memoryGateExtracts", () => {
  it("extracts at and above the threshold and skips below it", () => {
    expect(memoryGateExtracts({ probability: 0.15, threshold: 0.15 })).toBe(true);
    expect(memoryGateExtracts({ probability: 0.16, threshold: 0.15 })).toBe(true);
    expect(memoryGateExtracts({ probability: 0.149, threshold: 0.15 })).toBe(false);
  });
});
