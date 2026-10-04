import type { MatchingCase } from "#evals/chatImport/memberMatching/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { withFillers } from "#evals/chatImport/memberMatching/corpus/fillers";
import {
  MATCHING_CORPUS,
  MATCHING_HELD_OUT_MIN_CASES,
  MATCHING_MIN_MEMBERS,
  MATCHING_MIN_NULL_SHARE,
  validateMatchingCorpus,
  validateMatchingSplits,
} from "#evals/chatImport/memberMatching/corpus/index";
import { offlineMemberResults } from "#evals/chatImport/memberMatching/evaluate";
import { MATCHING_SHORTLIST_RECALL_GATE } from "#evals/chatImport/memberMatching/gates";
import { scoreRun } from "#evals/chatImport/memberMatching/score";

const MEMBER = { memberId: "m1", name: "Maya Ortiz", emailLocalPart: null };

const emptyCase = (id: string) =>
  ({
    id,
    provider: "discord",
    categories: [],
    members: [],
    people: [],
    gold: {},
  }) satisfies MatchingCase;

const fillersOf = (id: string) =>
  Array.map(withFillers(emptyCase(id)).people, (person) => person.username);

const offlineRun = () =>
  scoreRun({
    run: 1,
    online: false,
    results: Array.flatMap(MATCHING_CORPUS, offlineMemberResults),
    durationMs: 0,
  });

describe("member matching corpus", () => {
  it("keeps both splits valid, large enough and at least two-fifths gold null", () => {
    const { dev, heldOut } = validateMatchingSplits();

    expect(dev.problems).toEqual([]);
    expect(heldOut.problems).toEqual([]);
    expect(dev.members).toBeGreaterThanOrEqual(MATCHING_MIN_MEMBERS);
    expect(dev.nullShare).toBeGreaterThanOrEqual(MATCHING_MIN_NULL_SHARE);
    expect(heldOut.cases).toBeGreaterThanOrEqual(MATCHING_HELD_OUT_MIN_CASES);
  });

  it("reports a gold that names a missing person", () => {
    const broken = { ...emptyCase("broken"), members: [MEMBER], gold: { m1: "u9" } };

    expect(validateMatchingCorpus([broken]).problems).toEqual(
      expect.arrayContaining(["broken: gold for m1 names unknown u9"]),
    );
  });

  it("seeds the filler crowd per case", () => {
    expect(fillersOf("a")).toEqual(fillersOf("a"));
    expect(fillersOf("a")).not.toEqual(fillersOf("b"));
    expect(fillersOf("a")).toHaveLength(6);
  });

  it("shortlists the gold person above the recall gate", () => {
    const metrics = offlineRun();

    expect(metrics.shortlistRecall ?? 0).toBeGreaterThanOrEqual(MATCHING_SHORTLIST_RECALL_GATE);
    expect(metrics.shortlistMisses).toEqual([]);
  });
});
