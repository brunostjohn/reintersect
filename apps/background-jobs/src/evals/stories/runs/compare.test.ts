import type { LoadedStoryRun } from "#evals/stories/runs/compare";
import type { StoryRunHeader } from "#evals/stories/runs/types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { renderStoryComparison, selectBakeOffWinner } from "#evals/stories/runs/compare";

interface RunOptions {
  readonly model: string;
  readonly primary: number | null;
  readonly latencyP50Ms: number;
  readonly passed?: boolean;
  readonly mode?: StoryRunHeader["identity"]["mode"];
  readonly promptVersion?: string;
}

const run = ({
  model,
  primary,
  latencyP50Ms,
  passed = true,
  mode = "live",
  promptVersion = "p1",
}: RunOptions): LoadedStoryRun => ({
  path: `${model}.json`,
  header: {
    kind: "stories-run",
    createdAt: "2026-10-24T00:00:00.000Z",
    identity: {
      suite: "write",
      stage: "writer",
      mode,
      corpusVersion: "2026-10-24.1",
      seeds: [1, 2, 3],
      runs: 1,
      provider: "OpenAICodex",
      model,
      reasoning: "medium",
      promptVersion,
      judge: {
        provider: "OpenAICodex",
        model: "gpt-5.6-sol",
        reasoning: "low",
        promptVersion: "j1",
      },
      embeddingModel: null,
      harnessVersion: "h1",
    },
    summary: {
      primaryLabel: "faithfulness x100",
      primary,
      primaryWorst: primary,
      latencyP50Ms,
      latencyP95Ms: latencyP50Ms * 2,
      costUsd: 1,
      calls: 10,
      failedCalls: 0,
      fallbackCalls: 0,
      metrics: { citationCoverage: 1 },
    },
    gates: [
      {
        gate: "canary leaks",
        bound: "atMost",
        threshold: 0,
        measured: passed ? 0 : 1,
        passed,
      },
    ],
    leaks: [],
  },
});

const winnerModel = (runs: ReadonlyArray<LoadedStoryRun>) =>
  Option.map(selectBakeOffWinner(runs), ({ winner }) => winner.header.identity.model);

describe("selectBakeOffWinner", () => {
  it("picks the fastest run within two points of the best run that passes every gate", () => {
    expect(
      winnerModel([
        run({ model: "slow-best", primary: 90, latencyP50Ms: 2000 }),
        run({ model: "fast-close", primary: 88.5, latencyP50Ms: 900 }),
        run({ model: "fastest-far", primary: 80, latencyP50Ms: 300 }),
      ]),
    ).toEqual(Option.some("fast-close"));
  });

  it("never lets a run that fails a gate set the bar or win", () => {
    expect(
      winnerModel([
        run({ model: "leaky", primary: 99, latencyP50Ms: 100, passed: false }),
        run({ model: "clean", primary: 85, latencyP50Ms: 1500 }),
      ]),
    ).toEqual(Option.some("clean"));
  });

  it("ignores dry runs and runs without a score", () => {
    expect(
      winnerModel([
        run({ model: "oracle", primary: 100, latencyP50Ms: 0, mode: "dryRun" }),
        run({ model: "unscored", primary: null, latencyP50Ms: 100 }),
      ]),
    ).toEqual(Option.none());
  });

  it("warns when the runs differ in anything but the model", () => {
    const rendered = renderStoryComparison([
      run({ model: "a", primary: 90, latencyP50Ms: 1000 }),
      run({ model: "b", primary: 90, latencyP50Ms: 900, promptVersion: "p2" }),
    ]);

    expect(rendered).toContain("prompt version");
    expect(rendered).toContain("winner: b");
  });

  it("warns when the judge ran on a different subscription", () => {
    const codexJudged = run({ model: "a", primary: 90, latencyP50Ms: 1000 });
    const claudeJudged = run({ model: "b", primary: 90, latencyP50Ms: 900 });
    const rendered = renderStoryComparison([
      codexJudged,
      {
        ...claudeJudged,
        header: {
          ...claudeJudged.header,
          identity: {
            ...claudeJudged.header.identity,
            judge: {
              provider: "AnthropicClaudeCode",
              model: "claude-opus-5-5",
              reasoning: "low",
              promptVersion: "j1",
            },
          },
        },
      },
    ]);

    expect(rendered).toContain("the runs differ in judge");
  });
});
