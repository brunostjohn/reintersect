import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { authorName, REPLY_CHAIN_CASES } from "#evals/chatImport/replyChains/corpus";
import { checkReplyChainCorpus, MIN_CORPUS_CASES } from "#evals/chatImport/replyChains/offline";

describe("reply chain corpus", () => {
  it("rebuilds every labelled chain, alone and interleaved with noise", () => {
    const check = checkReplyChainCorpus(REPLY_CHAIN_CASES, 1);

    expect(check.integrity).toEqual([]);
    expect(check.isolated).toEqual([]);
    expect(check.interleaved).toEqual([]);
    expect(check.states).toBe(check.cases);
    expect(check.cases).toBeGreaterThanOrEqual(MIN_CORPUS_CASES);
  });

  it("assigns the same authors for a seed and different ones across seeds", () => {
    const names = (seed: number) => Array.makeBy(6, (index) => authorName(seed, index, index % 3));

    expect(names(1)).toEqual(names(1));
    expect(names(1)).not.toEqual(names(2));
  });

  it("reports a corpus that is too small or one-sided", () => {
    const positives = Array.filter(REPLY_CHAIN_CASES, ({ promote }) => promote);
    const check = checkReplyChainCorpus(Array.take(positives, 20), 1);

    expect(check.integrity).toHaveLength(3);
  });
});
