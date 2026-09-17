import type { MemoryEvalGold } from "#evals/memory/judge/gold";
import { describe, expect, it } from "vitest";
import {
  coreGoldMemories,
  goldEntities,
  memoryJudgeIssues,
  requiredGoldEntities,
  requiredGoldRelations,
  scoreMemoryJudge,
} from "#evals/memory/judge/gold";

const EMPTY_GOLD: MemoryEvalGold = { memories: [], relations: [] };

const gold: MemoryEvalGold = {
  memories: [
    {
      id: "one",
      text: "Devin Alvarez owns the billing service from 14 September 2026.",
      kind: "profile",
      salience: "core",
      scope: { kind: "member", memberHandle: "m2" },
      entities: [
        { name: "Devin Alvarez", type: "person" },
        { name: "billing service", type: "system" },
      ],
      supersedes: null,
      required: true,
    },
    {
      id: "two",
      text: "A new Meilisearch index only appears after meiliConfigure runs.",
      kind: "knowledge",
      salience: "useful",
      scope: { kind: "circle", circleHandle: "c1" },
      entities: [
        { name: "Meilisearch", type: "system" },
        { name: "meiliConfigure", type: "system" },
      ],
      supersedes: null,
      required: true,
    },
    {
      id: "three",
      text: "Priya Natarajan handed the billing service over in the week of 14 September 2026.",
      kind: "profile",
      salience: "detail",
      scope: { kind: "member", memberHandle: "m3" },
      entities: [
        { name: "Priya Natarajan", type: "person" },
        { name: "Billing Service", type: "system" },
      ],
      supersedes: null,
      required: false,
    },
  ],
  relations: [
    {
      id: "rel-devin-owns-billing-service",
      subject: "Devin Alvarez",
      relation: "owns",
      aliases: ["owner_of"],
      object: "billing service",
      required: true,
    },
    {
      id: "rel-priya-hands-over-billing-service",
      subject: "Priya Natarajan",
      relation: "worked_on",
      aliases: [],
      object: "billing service",
      required: false,
    },
  ],
};

describe("memory gold selectors", () => {
  it("keeps one entity per normalised name across the whole gold set", () => {
    expect(goldEntities(gold.memories).map((entity) => entity.name)).toEqual([
      "Devin Alvarez",
      "billing service",
      "Meilisearch",
      "meiliConfigure",
      "Priya Natarajan",
    ]);
  });

  it("leaves optional gold out of the required entity and relation denominators", () => {
    expect(requiredGoldEntities(gold).map((entity) => entity.name)).toEqual([
      "Devin Alvarez",
      "billing service",
      "Meilisearch",
      "meiliConfigure",
    ]);
    expect(requiredGoldRelations(gold).map((relation) => relation.id)).toEqual([
      "rel-devin-owns-billing-service",
    ]);
    expect(coreGoldMemories(gold).map((memory) => memory.id)).toEqual(["one"]);
  });
});

describe("memory judge scoring", () => {
  it("credits a partial match at half and ignores gold the fixture does not require", () => {
    const score = scoreMemoryJudge({
      gold,
      producedCount: 3,
      matches: [
        { goldId: "one", producedIndex: 0, verdict: "equivalent", reason: "same owner and date" },
        { goldId: "two", producedIndex: 1, verdict: "partial", reason: "drops meiliConfigure" },
        { goldId: "three", producedIndex: null, verdict: "missing", reason: "not produced" },
      ],
      extras: [{ producedIndex: 2, verdict: "acceptable", reason: "useful and supported" }],
    });

    expect(score.requiredGold).toBe(2);
    expect(score.recall).toBe(0.75);
    expect(score.precision).toBe(1);
    expect(score.matchedProduced).toBe(2);
    expect(score.acceptableExtras).toBe(1);
    expect(score.missing).toBe(0);
  });

  it("counts noise against precision without changing recall", () => {
    const score = scoreMemoryJudge({
      gold,
      producedCount: 4,
      matches: [
        { goldId: "one", producedIndex: 0, verdict: "equivalent", reason: "" },
        { goldId: "two", producedIndex: 1, verdict: "equivalent", reason: "" },
        { goldId: "three", producedIndex: null, verdict: "missing", reason: "" },
      ],
      extras: [
        { producedIndex: 2, verdict: "noise", reason: "a request, not a memory" },
        { producedIndex: 3, verdict: "wrong", reason: "the messages contradict it" },
      ],
    });

    expect(score.recall).toBe(1);
    expect(score.precision).toBe(0.5);
    expect(score.noiseExtras).toBe(1);
    expect(score.wrongExtras).toBe(1);
    expect(score.f1).toBeCloseTo(2 / 3, 10);
  });

  it("treats an empty gold set and no produced memories as complete", () => {
    const score = scoreMemoryJudge({
      gold: EMPTY_GOLD,
      producedCount: 0,
      matches: [],
      extras: [],
    });

    expect(score.recall).toBe(1);
    expect(score.precision).toBe(1);
    expect(score.f1).toBe(1);
  });

  it("reports every unusable reference instead of silently dropping it", () => {
    const issues = memoryJudgeIssues({
      gold,
      producedCount: 2,
      matches: [
        { goldId: "one", producedIndex: 5, verdict: "equivalent", reason: "" },
        { goldId: "one", producedIndex: 0, verdict: "equivalent", reason: "" },
        { goldId: "unknown", producedIndex: 1, verdict: "equivalent", reason: "" },
      ],
      extras: [{ producedIndex: 0, verdict: "acceptable", reason: "" }],
    });

    expect(issues).toContain('matches: gold "two" has no verdict');
    expect(issues).toContain('matches: gold "three" has no verdict');
    expect(issues).toContain('matches: gold "one" appears more than once');
    expect(issues).toContain('matches: unknown gold id "unknown"');
    expect(issues).toContain("matches: producedIndex 5 is outside the produced list");
    expect(issues).toContain("extras: produced memory 0 is already matched to a gold memory");
  });

  it("requires a verdict for every produced memory", () => {
    const issues = memoryJudgeIssues({
      gold: EMPTY_GOLD,
      producedCount: 2,
      matches: [],
      extras: [{ producedIndex: 0, verdict: "noise", reason: "" }],
    });

    expect(issues).toEqual(["extras: produced memory 1 is neither matched nor judged as an extra"]);
  });
});
