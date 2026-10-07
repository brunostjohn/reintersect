import type { NamedSlackTitleFixture, SlackTitleRunArtifact } from "#evals/slack/types";
import { describe, expect, it } from "@effect/vitest";
import { scoreSlackTitleRun } from "#evals/slack/titleCorpus";

const FIXTURE: NamedSlackTitleFixture = {
  name: "lowercase-bug",
  fixture: {
    description: "A lowercase author.",
    input: {
      authorName: "sam",
      channelName: "#eng",
      firstMessage: "deploy is broken again",
      replies: [],
      voiceSample: ["ship it", "db is slow again lol"],
    },
    referenceTitle: "deploy is broken again",
  },
};

const result = (candidate: string, run: number) => ({
  fixture: FIXTURE.name,
  run,
  model: "openai/gpt-6-luna",
  attempts: 1,
  firstViolations: [],
  candidate,
  accepted: true,
  durationMs: run * 100,
});

describe("scoreSlackTitleRun", () => {
  it("scores each candidate with the deterministic checks and reports integrity", () => {
    const artifact: SlackTitleRunArtifact = {
      mode: "titles-run",
      createdAt: "2026-09-27T00:00:00.000Z",
      promptVersion: "test",
      runs: 3,
      results: [
        result("the deploy broke again", 1),
        { ...result("Deploy Is Broken Again.", 2), attempts: 2, accepted: false },
        { ...result("deploy broken", 3), fixture: "unknown" },
      ],
      failures: [],
    };

    const { latencyMs, integrity, scores } = scoreSlackTitleRun({ artifact, fixtures: [FIXTURE] });

    expect(integrity).toEqual({
      expected: 3,
      completed: 3,
      failed: 0,
      accepted: 2,
      retried: 1,
      unmatchedFixtures: ["unknown"],
    });
    expect(latencyMs).toEqual({ p50: 200, p95: 300 });
    expect(scores[0]).toMatchObject({ passed: 5, total: 5 });
    expect(scores[1]?.checks).toEqual({
      withinLength: true,
      noTrailingPeriod: false,
      noQuotes: true,
      casingMatches: false,
      passesPostCheck: false,
    });
  });
});
