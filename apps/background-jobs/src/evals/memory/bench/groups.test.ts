import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  memoryBenchAddedSessions,
  memoryBenchBaseSessions,
  memoryBenchCaseGroups,
  memoryBenchSkippedSessionIds,
} from "#evals/memory/bench/groups";

const SESSION_DATE = new Date("2026-05-01T09:00:00.000Z");

interface CaseFixture {
  readonly addedSessionIds?: ReadonlyArray<string>;
  readonly baseCaseId?: string | null;
  readonly benchmark?: MemoryBenchmarkCase["benchmark"];
  readonly caseId: string;
  readonly sessionIds?: ReadonlyArray<string>;
}

const caseOf = ({
  addedSessionIds = [],
  baseCaseId = null,
  benchmark = "locomo",
  caseId,
  sessionIds = ["session-1"],
}: CaseFixture): MemoryBenchmarkCase => ({
  benchmark,
  caseId,
  baseCaseId,
  addedSessionIds,
  circles: [],
  people: [{ handle: "m1", name: "Caroline", role: "person" }],
  sessions: Array.map(sessionIds, (id) => ({
    id,
    date: SESSION_DATE,
    turns: [{ id: `${id}:1`, speaker: "m1", text: "I adopted a greyhound." }],
  })),
  questions: [],
});

const groupIds = (groups: ReturnType<typeof memoryBenchCaseGroups>) =>
  Array.map(groups, (group) => [
    group.baseCaseId,
    Array.map(group.cases, (benchCase) => benchCase.caseId),
  ]);

describe("memoryBenchCaseGroups", () => {
  it("gives every case without a base its own group, in file order", () => {
    const groups = memoryBenchCaseGroups([
      caseOf({ caseId: "locomo-1" }),
      caseOf({ caseId: "locomo-2" }),
    ]);

    expect(groupIds(groups)).toStrictEqual([
      [null, ["locomo-1"]],
      [null, ["locomo-2"]],
    ]);
  });

  it("joins the cases that share a base into one group and keeps file order", () => {
    const groups = memoryBenchCaseGroups([
      caseOf({ baseCaseId: "locomo-1", caseId: "locomo-plus-0" }),
      caseOf({ baseCaseId: "locomo-2", caseId: "locomo-plus-1" }),
      caseOf({ baseCaseId: "locomo-1", caseId: "locomo-plus-2" }),
      caseOf({ caseId: "locomo-3" }),
    ]);

    expect(groupIds(groups)).toStrictEqual([
      ["locomo-1", ["locomo-plus-0", "locomo-plus-2"]],
      ["locomo-2", ["locomo-plus-1"]],
      [null, ["locomo-3"]],
    ]);
  });

  it("returns no groups for no cases", () => {
    expect(memoryBenchCaseGroups([])).toStrictEqual([]);
  });
});

describe("memoryBenchBaseSessions", () => {
  it("drops the added sessions and the benchmark's skipped sessions from the base", () => {
    const benchCase = caseOf({
      addedSessionIds: ["cue"],
      baseCaseId: "locomo-1",
      benchmark: "locomo-plus",
      caseId: "locomo-plus-0",
      sessionIds: ["session-1", "cue", "trigger", "session-2"],
    });

    expect(memoryBenchSkippedSessionIds(benchCase)).toStrictEqual(["trigger"]);
    expect(Array.map(memoryBenchBaseSessions(benchCase), (session) => session.id)).toStrictEqual([
      "session-1",
      "session-2",
    ]);
    expect(Array.map(memoryBenchAddedSessions(benchCase), (session) => session.id)).toStrictEqual([
      "cue",
    ]);
  });

  it("keeps every session in the base of a benchmark that adds none", () => {
    const benchCase = caseOf({ caseId: "locomo-1", sessionIds: ["session-1", "session-2"] });

    expect(memoryBenchSkippedSessionIds(benchCase)).toStrictEqual([]);
    expect(memoryBenchBaseSessions(benchCase)).toHaveLength(2);
    expect(memoryBenchAddedSessions(benchCase)).toStrictEqual([]);
  });
});
