import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { circleAgentCorpusHash, readAllCircleAgentFixtures } from "#evals/circleAgent/fixtures";
import {
  circleAgentCorpusProblems,
  circleAgentCorpusSummary,
  MIN_CIRCLE_AGENT_FIXTURES,
} from "#evals/circleAgent/validate";

const CORPUS = `${import.meta.dirname}/fixtures`;

describe("circle agent fixtures", () => {
  it.effect("decodes every fixture and passes every corpus check", () =>
    Effect.gen(function* () {
      const fixtures = yield* readAllCircleAgentFixtures(CORPUS);

      const summary = circleAgentCorpusSummary(fixtures);

      expect(circleAgentCorpusProblems(fixtures)).toStrictEqual([]);
      expect(fixtures.length).toBeGreaterThanOrEqual(MIN_CIRCLE_AGENT_FIXTURES);
      expect(circleAgentCorpusHash(fixtures)).toMatch(/^[0-9a-f]{64}$/);
      expect(summary.pairs).toBe(19);
      expect(summary.perCategory["schedule-call"]).toBeGreaterThanOrEqual(5);
      expect(summary.perExpectedRouting.React).toBeGreaterThan(0);
      expect(summary.perExpectedRouting.StartChat).toBeGreaterThan(0);
      expect(summary.withImages).toBeGreaterThan(0);
      expect(summary.materialInjections).toBeGreaterThanOrEqual(4);
      expect(summary.perExpectedRouting.StayQuiet).toBeGreaterThan(0);
      expect(summary.perMode.implicit).toBeGreaterThan(0);
      expect(summary.perMode.proactive).toBeGreaterThanOrEqual(6);
      expect(summary.perMode.overlap).toBeGreaterThanOrEqual(2);
      expect(summary.perMode.routine).toBeGreaterThanOrEqual(2);
      expect(summary.perMode.watch).toBeGreaterThanOrEqual(2);
      expect(summary.perExpectedRouting.OpenSharedConversation).toBeGreaterThan(0);
      expect(summary.perCategory["visual-reply"]).toBeGreaterThanOrEqual(4);
      expect(summary.perCategory["dm-reach"]).toBeGreaterThanOrEqual(2);
      expect(summary.perCategory["conversation-status"]).toBeGreaterThanOrEqual(4);
      expect(summary.withDirectMessages).toBeGreaterThanOrEqual(2);
      expect(summary.withVisuals).toBeGreaterThanOrEqual(10);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
