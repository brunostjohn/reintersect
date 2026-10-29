import type { InteractiveRequestReport } from "#evals/stories/interactive/outcome";
import { describe, expect, it } from "@effect/vitest";
import { failedReport, NOT_APPLICABLE } from "#evals/stories/interactive/outcome";
import { scoreInteractive } from "#evals/stories/interactive/score";

const fixture = {
  id: "1:t01:agent:plain",
  seed: 1,
  themeId: "t01",
  kind: "agent" as const,
  privateRun: false,
  instruction: "Sum up",
};

const applied = (overrides: Partial<InteractiveRequestReport>): InteractiveRequestReport => ({
  ...failedReport({ fixture, reason: "unused" }),
  outcome: "applied",
  reason: null,
  mode: "agent",
  model: "openai/gpt-6.1-sol",
  ttftMs: 1000,
  totalMs: 4000,
  promptChars: 4000,
  sentences: 2,
  citationCoverage: 1,
  outsideUnchanged: true,
  fixedUnchanged: true,
  adherence: "followed",
  ...overrides,
});

describe("scoreInteractive", () => {
  it("leaves requests that don't apply to a theme out of every denominator", () => {
    const metrics = scoreInteractive([
      applied({}),
      failedReport({ fixture, reason: NOT_APPLICABLE }),
    ]);

    expect(metrics.requests).toBe(1);
    expect(metrics.notApplicable).toBe(1);
    expect(metrics.applied).toBe(1);
  });

  it("takes the worst citation coverage and the share of untouched outside text", () => {
    const metrics = scoreInteractive([
      applied({ citationCoverage: 0.5, outsideUnchanged: false }),
      applied({ citationCoverage: 1 }),
      applied({ kind: "steerStyle", mode: "style", citationCoverage: null }),
    ]);

    expect(metrics.citationCoverage).toBe(0.5);
    expect(metrics.outsideUnchanged).toBeCloseTo(2 / 3, 5);
    expect(metrics.fixedUnchanged).toBe(1);
  });

  it("splits latency by /agent and Steer and scores adherence with partial credit", () => {
    const metrics = scoreInteractive([
      applied({ ttftMs: 800, totalMs: 3000 }),
      applied({ ttftMs: 1200, totalMs: 5000, adherence: "partly" }),
      applied({ kind: "steerCited", mode: "cited", totalMs: 2000, adherence: "ignored" }),
    ]);

    expect(metrics.agentTtftP50Ms).toBe(800);
    expect(metrics.steerP50Ms).toBe(2000);
    expect(metrics.adherence).toBeCloseTo(0.5, 5);
  });

  it("counts model and write failures as infrastructure, and empty answers apart", () => {
    const metrics = scoreInteractive([
      failedReport({ fixture, reason: "model" }),
      failedReport({ fixture, reason: "empty" }),
    ]);

    expect(metrics.infrastructureFailures).toBe(1);
    expect(metrics.emptyOrUnchanged).toBe(1);
    expect(metrics.applied).toBe(0);
  });
});
