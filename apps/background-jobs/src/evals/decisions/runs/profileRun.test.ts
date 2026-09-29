import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit } from "effect";
import {
  readDecisionEvalProfileFixtures,
  runDecisionEvalProfile,
} from "#evals/decisions/runs/profileRun";
import { DECISION_EVAL_PROFILES } from "#evals/decisions/runs/profiles";

const extractionDirectory = new URL("../fixtures/extraction", import.meta.url).pathname;

const config = ConfigProvider.fromMap(
  new Map([
    ["AI_DECISION_EXTRACTION_MODEL", "test/extraction"],
    ["AI_DECISION_EXTRACTION_REASONING", "high"],
    ["AI_DECISION_JUDGE_MODEL", "test/judge"],
    ["AI_DECISION_JUDGE_REASONING", "medium"],
  ]),
);

describe("decision eval profile runs", () => {
  it.scoped("selects the exact smoke fixtures independently of ambient selectors", () =>
    Effect.gen(function* () {
      const fixtures = yield* readDecisionEvalProfileFixtures({
        directory: extractionDirectory,
        profile: DECISION_EVAL_PROFILES.smoke,
      }).pipe(
        Effect.withConfigProvider(
          ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", "01,02,04"]])),
        ),
      );

      expect(fixtures.map(({ name }) => name)).toEqual([
        "03-notification-defaults.json",
        "05-mobile-offline-drafts.json",
        "10-status-page-incident.json",
        "13-caching-proposal-accepted.json",
        "17-caching-proposal-unaccepted.json",
        "21-late-reversal.json",
        "23-oncall-handoff-accepted.json",
        "31-unresolved-scope-question.json",
        "37-rma-two-self-commitments.json",
        "38-rma-one-self-commitment.json",
        "43-invoice-delivery-late-constraint-accepted.json",
        "44-invoice-delivery-late-constraint-unresolved.json",
        "51-thumbs-up-closeout.json",
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("records canonical profile and model metadata without model calls", () =>
    Effect.gen(function* () {
      const result = yield* runDecisionEvalProfile({
        directory: extractionDirectory,
        profile: "smoke",
        onlyFlagPresent: false,
        execute: ({ profile, fixtures }) =>
          Effect.succeed({
            summary: {
              runs: profile.runs,
              fixtures: fixtures.length,
            },
          }),
      });

      expect(result.mode).toBe("fresh");
      expect(result.profile).toBe("smoke");
      expect(result.selectedFixtureNames).toHaveLength(13);
      expect(result.corpusHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.concurrency).toBe(8);
      expect(result.metricVersion).toBeTruthy();
      expect(result.extractionSchemaVersion).toBe("1");
      expect(result.retryPolicyVersion).toBeTruthy();
      expect(result.runCount).toBe(1);
      expect(result.graphGrading).toBe(false);
      expect(result.extractionModel).toBe("test/extraction");
      expect(result.extractionReasoningEffort).toBe("high");
      expect(result.judgePromptVersion).toBeNull();
      expect(result.judgeModel).toBeNull();
      expect(result.judgeReasoningEffort).toBeNull();
      expect(result.summary).toEqual({ runs: 1, fixtures: 13 });
    }).pipe(Effect.provide(BunContext.layer), Effect.withConfigProvider(config)),
  );

  it.scoped("selects and records the full candidate corpus metadata", () =>
    Effect.gen(function* () {
      const result = yield* runDecisionEvalProfile({
        directory: extractionDirectory,
        profile: "candidate",
        onlyFlagPresent: false,
        execute: ({ profile, fixtures }) =>
          Effect.succeed({
            summary: {
              runs: profile.runs,
              fixtures: fixtures.length,
            },
          }),
      });

      expect(result.selectedFixtureNames).toHaveLength(66);
      expect(result.selectedFixtureNames[0]).toBe("01-zero-replica-outage.json");
      expect(result.selectedFixtureNames[52]).toBe("53-reactions-without-proposal.json");
      expect(result.selectedFixtureNames[64]).toBe("65-resource-unavailable.json");
      expect(result.selectedFixtureNames[65]).toBe("66-support-hours-personal-commitment.json");
      expect(result.runCount).toBe(1);
      expect(result.graphGrading).toBe(true);
      expect(result.extractionPromptVersion).toBeTruthy();
      expect(result.extractionModel).toBe("test/extraction");
      expect(result.extractionReasoningEffort).toBe("high");
      expect(result.judgePromptVersion).toBeTruthy();
      expect(result.judgeModel).toBe("test/judge");
      expect(result.judgeReasoningEffort).toBe("medium");
      expect(result.summary).toEqual({ runs: 1, fixtures: 66 });
    }).pipe(Effect.provide(BunContext.layer), Effect.withConfigProvider(config)),
  );

  it.scoped("rejects raw --only for named profiles before execution", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        runDecisionEvalProfile({
          directory: extractionDirectory,
          profile: "candidate",
          onlyFlagPresent: true,
          execute: () => Effect.succeed({}),
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(exit.cause).toMatchObject({
          _tag: "Fail",
          error: {
            _tag: "DecisionEvalProfileRunError",
            message: "Named profile candidate cannot be combined with --only",
          },
        });
      }
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
