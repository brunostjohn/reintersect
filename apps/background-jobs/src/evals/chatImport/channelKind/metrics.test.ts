import type { ChannelKindRun, ChannelResult } from "#evals/chatImport/channelKind/types";
import { describe, expect, it } from "@effect/vitest";
import {
  bySource,
  ruleGateFailures,
  runGateFailures,
  scoreChannels,
  totalCostUsd,
  unanswered,
} from "#evals/chatImport/channelKind/metrics";

const result = (overrides: Partial<ChannelResult> & Pick<ChannelResult, "id">): ChannelResult => ({
  expected: "chat",
  hard: false,
  asked: false,
  answered: false,
  kind: "chat",
  source: "shape",
  ...overrides,
});

const run = (channels: ReadonlyArray<ChannelResult>, costUsd: number | null = 0.0002) =>
  ({ run: 1, costUsd, channels }) satisfies ChannelKindRun;

const CHAT = Array.from({ length: 18 }, (_, index) => result({ id: `chat-${index}` }));

const POSTS = Array.from({ length: 2 }, (_, index) =>
  result({ id: `posts-${index}`, expected: "posts", kind: "posts", source: "metadata" }),
);

describe("scoreChannels", () => {
  it("counts a chat channel turned conversations-only as a false one, and the reverse as missed", () => {
    const score = scoreChannels([
      ...POSTS,
      result({ id: "wrongly-posts", kind: "posts", source: "model", asked: true, answered: true }),
      result({ id: "wrongly-chat", expected: "posts", source: "fallback" }),
      result({ id: "fine" }),
    ]);

    expect(score).toMatchObject({
      channels: 5,
      correct: 3,
      accuracy: 0.6,
      falsePosts: ["wrongly-posts"],
      missedPosts: ["wrongly-chat"],
    });
    expect(score.postsPrecision).toBeCloseTo(2 / 3);
    expect(score.postsRecall).toBeCloseTo(2 / 3);
  });

  it("reports no ratio when there is nothing to divide by", () => {
    expect(scoreChannels([])).toMatchObject({
      accuracy: null,
      postsPrecision: null,
      postsRecall: null,
    });
  });

  it("splits the answers by what decided them", () => {
    expect(
      bySource([...POSTS, result({ id: "a" }), result({ id: "b", expected: "posts" })]),
    ).toEqual({ metadata: { channels: 2, correct: 2 }, shape: { channels: 2, correct: 1 } });
  });
});

describe("gates", () => {
  it("passes a clean run and leaves hard channels out of the gate", () => {
    const hard = result({ id: "hard", expected: "posts", hard: true, source: "fallback" });
    const asked = result({ id: "asked", asked: true, answered: true, source: "model" });

    expect(ruleGateFailures([...CHAT, ...POSTS, hard])).toEqual([]);
    expect(runGateFailures([run([...CHAT, ...POSTS, hard, asked])])).toEqual([]);
  });

  it("fails when a rule alone gets a channel wrong", () => {
    expect(ruleGateFailures([...CHAT, result({ id: "bad", expected: "posts" })])).toEqual([
      "the rules got 1 of 19 channels wrong without asking the model",
    ]);
  });

  it("fails a run with an unanswered question, nothing asked, or too many false ones", () => {
    const silent = result({ id: "silent", asked: true, source: "fallback" });
    const falsePosts = result({
      id: "false",
      kind: "posts",
      asked: true,
      answered: true,
      source: "model",
    });

    expect(unanswered([run([silent])])).toBe(1);
    expect(runGateFailures([run([...CHAT, ...POSTS, silent])])).toEqual([
      "1 asked channels got no answer from the model",
    ]);
    expect(runGateFailures([run([...CHAT, ...POSTS])])).toEqual([
      "no channel was asked, so nothing was measured",
    ]);
    expect(runGateFailures([run([...POSTS, falsePosts, result({ id: "fine" })])])).toEqual([
      "accuracy 0.75 is below 0.95",
      `conversations-only precision ${2 / 3} is below 0.95`,
    ]);
  });

  it("adds the cost of every run", () => {
    expect(totalCostUsd([run([], 0.0002), run([], null), run([], 0.0003)])).toBeCloseTo(0.0005);
  });
});
