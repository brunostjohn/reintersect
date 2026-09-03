import type { DecisionConversation, DecisionExtractionWire } from "@reintersect/decisions";
import type { DecisionEvalExpectation } from "#evals/decisions/extraction/assertions";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/decisions";
import { ConfigProvider, Effect } from "effect";
import { replayDecisionExtractionRun } from "#evals/decisions/artifacts/replay";
import { countDecisionEvalAssertions } from "#evals/decisions/extraction/assertions";
import { deterministicDecisionEvalId } from "#evals/decisions/extraction/identifierMapping";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-replay",
  referenceTime: "2026-08-17T20:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Replay" }],
  members: [{ memberId: "member-one", displayName: "One" }],
  messages: [
    {
      messageId: "message-one",
      kind: "post",
      authorMemberId: "member-one",
      parentMessageId: null,
      createdAt: "2026-08-17T19:00:00.000Z",
      content: [{ type: "text", text: "The team should proceed." }],
    },
  ],
} satisfies DecisionConversation;

type DecidedWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

const mappedMessageOne = deterministicDecisionEvalId("01-replay.json", "message-one");

const wire = (statement: string): DecidedWire => ({
  outcome: "decided",
  decision: {
    statement,
    contributors: [],
    sources: [{ messageId: mappedMessageOne, quote: null }],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
});

const expectation = {
  expectedOutcome: "decided",
  decisionIncludes: ["repaired"],
  requiredEvidenceIncludes: [],
  requiredActionItems: [],
  forbiddenActionIncludes: [],
  forbiddenOptionIncludes: [],
  expectedActionCount: null,
  requiredReviewTriggerIncludes: [],
  expectedReviewTriggerCount: null,
  requiredOptions: [],
} satisfies DecisionEvalExpectation;

const goldGraph = {
  decision: {
    statement: "The team should proceed.",
    sourceMessageIds: ["message-one"],
    contributorMemberIds: [],
    evidenceKeys: [],
    goalKeys: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
};

const writeFixture = Effect.fn("evals.decisions.replayTest.fixture")(function* (
  root: string,
  fixtureNames: readonly string[] = ["01-replay"],
) {
  const fileSystem = yield* FileSystem.FileSystem;

  for (const fixtureName of fixtureNames) {
    const fixtureDirectory = `${root}/${fixtureName}`;
    yield* fileSystem.makeDirectory(fixtureDirectory);
    yield* fileSystem.writeFileString(
      `${fixtureDirectory}/conversation.json`,
      JSON.stringify(conversation),
    );
    yield* fileSystem.writeFileString(
      `${fixtureDirectory}/expectation.json`,
      JSON.stringify(expectation),
    );
    yield* fileSystem.writeFileString(
      `${fixtureDirectory}/goldGraph.json`,
      JSON.stringify(goldGraph),
    );
  }
});

const writeRun = Effect.fn("evals.decisions.replayTest.run")(function* (
  root: string,
  results: readonly Record<string, unknown>[],
  extractionPromptVersion = EXTRACTION_PROMPT_VERSION,
  metadata: Readonly<Record<string, unknown>> = {},
) {
  const fileSystem = yield* FileSystem.FileSystem;

  yield* fileSystem.writeFileString(
    `${root}/run.json`,
    JSON.stringify({
      ...metadata,
      summary: { extractionPromptVersion },
      results,
    }),
  );
});

const selectedFixtureConfig = ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", "01"]]));
const allFixtureConfig = ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", ""]]));

describe("decision extraction replay", () => {
  it.scoped("recomputes assertions and selects a successful repair wire", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeRun(root, [
        {
          fixture: "01-replay.json",
          status: "completed",
          model: "test-model",
          promptVersion: EXTRACTION_PROMPT_VERSION,
          initialWire: wire("Initial decision"),
          repair: { wire: wire("Repaired decision"), validationError: "initial issue" },
        },
      ]);

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(selectedFixtureConfig));
      const [result] = replay.results;

      expect(replay.mode).toBe("replay");
      expect(replay.sourceArtifactPath).toBe(`${root}/run.json`);
      expect(replay.source.profile).toBeNull();
      expect(replay.source.selectedFixtureNames).toBeNull();
      expect(replay.source.extractionPromptVersion).toBe(EXTRACTION_PROMPT_VERSION);
      expect(replay.source.extractionModel).toBe("test-model");
      expect(replay.source.extractionReasoningEffort).toBeNull();
      expect(replay.source.models).toEqual(["test-model"]);
      expect(replay.mismatches.fixtures).toEqual({
        missingInSource: [],
        missingInCurrent: [],
        extraInSource: [],
        duplicateInSource: [],
      });
      expect(replay.mismatches.versions.promptVersionMismatch).toBe(false);
      expect(replay.diagnostic.modelCalls).toBe(0);
      expect(result?.status).toBe("completed");
      expect(result?.wireSource).toBe("repair");
      if (result?.extraction?.outcome === "decided") {
        expect(result.extraction.decision.statement).toBe("Repaired decision");
      }
      expect(result?.evaluation.passed).toBe(result?.evaluation.total);
      expect(replay.summary.assertionsTotal).toBe(countDecisionEvalAssertions(expectation));
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("replays only explicitly selected smoke fixtures", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root, ["01-replay", "02-added"]);
      yield* writeRun(
        root,
        [
          {
            fixture: "01-replay.json",
            status: "completed",
            model: "result-model",
            promptVersion: EXTRACTION_PROMPT_VERSION,
            initialWire: wire("Selected decision"),
          },
        ],
        EXTRACTION_PROMPT_VERSION,
        {
          mode: "fresh",
          profile: "smoke",
          selectedFixtureNames: ["01-replay.json"],
          extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
          extractionModel: "profile-model",
          extractionReasoningEffort: "high",
        },
      );

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(allFixtureConfig));

      expect(replay.source.profile).toBe("smoke");
      expect(replay.source.selectedFixtureNames).toEqual(["01-replay.json"]);
      expect(replay.source.extractionPromptVersion).toBe(EXTRACTION_PROMPT_VERSION);
      expect(replay.source.extractionModel).toBe("profile-model");
      expect(replay.source.extractionReasoningEffort).toBe("high");
      expect(replay.current.fixtureNames).toEqual(["01-replay.json"]);
      expect(replay.mismatches.fixtures).toEqual({
        missingInSource: [],
        missingInCurrent: [],
        extraInSource: [],
        duplicateInSource: [],
      });
      expect(replay.summary.fixtures).toBe(1);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("keeps newly added fixtures in candidate replay denominators", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root, ["01-replay", "02-added"]);
      yield* writeRun(
        root,
        [
          {
            fixture: "01-replay.json",
            status: "completed",
            model: "test-model",
            promptVersion: EXTRACTION_PROMPT_VERSION,
            initialWire: wire("Existing decision"),
          },
        ],
        EXTRACTION_PROMPT_VERSION,
        {
          mode: "fresh",
          profile: "candidate",
          selectedFixtureNames: ["01-replay.json"],
          extractionModel: "test-model",
          extractionReasoningEffort: "high",
        },
      );

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(allFixtureConfig));

      expect(replay.current.fixtureNames).toEqual(["01-replay.json", "02-added.json"]);
      expect(replay.mismatches.fixtures.missingInSource).toEqual(["02-added.json"]);
      expect(replay.summary.fixtures).toBe(2);
      expect(replay.summary.failed).toBe(1);
      expect(replay.results[1]?.error).toBe("Current fixture has no stored result");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("marks selected fixtures missing from the current corpus", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeRun(
        root,
        [
          {
            fixture: "01-replay.json",
            status: "completed",
            initialWire: wire("Selected decision"),
          },
          {
            fixture: "02-removed.json",
            status: "completed",
            initialWire: wire("Removed decision"),
          },
        ],
        EXTRACTION_PROMPT_VERSION,
        {
          profile: "smoke",
          selectedFixtureNames: ["01-replay.json", "02-removed.json"],
        },
      );

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(allFixtureConfig));

      expect(replay.mismatches.fixtures.missingInCurrent).toEqual(["02-removed.json"]);
      expect(replay.diagnostic.fixtureSelectionComplete).toBe(false);
      expect(replay.current.fixtureNames).toEqual(["01-replay.json"]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("keeps invalid replay output invalid without trying repair", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      const invalidWire = wire("Invalid decision");
      yield* writeRun(root, [
        {
          fixture: "01-replay.json",
          status: "invalid",
          initialWire: {
            ...invalidWire,
            decision: {
              ...invalidWire.decision,
              sources: [{ messageId: "missing-message", quote: null }],
            },
          },
          repair: { wire: wire("Repaired decision"), error: "repair failed" },
        },
      ]);

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(selectedFixtureConfig));
      const [result] = replay.results;

      expect(result?.status).toBe("invalid");
      expect(result?.wireSource).toBe("initial");
      expect(result?.error).toContain("Unknown message reference");
      expect(result?.extraction).toBeUndefined();
      expect(replay.diagnostic.modelCalls).toBe(0);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("keeps missing output in the current assertion denominator", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeRun(root, []);

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(selectedFixtureConfig));
      const [result] = replay.results;

      expect(replay.mismatches.fixtures.missingInSource).toEqual(["01-replay.json"]);
      expect(replay.summary.fixtures).toBe(1);
      expect(replay.summary.failed).toBe(1);
      expect(replay.summary.assertionsTotal).toBe(countDecisionEvalAssertions(expectation));
      expect(result?.error).toBe("Current fixture has no stored result");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("reports fixture and prompt version mismatches explicitly", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeRun(
        root,
        [
          {
            fixture: "01-replay.json",
            status: "failed",
          },
          {
            fixture: "01-replay.json",
            status: "failed",
          },
          {
            fixture: "99-extra.json",
            status: "failed",
          },
        ],
        "old-version",
      );

      const replay = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      }).pipe(Effect.withConfigProvider(selectedFixtureConfig));

      expect(replay.mismatches.fixtures.duplicateInSource).toEqual(["01-replay.json"]);
      expect(replay.mismatches.fixtures.extraInSource).toEqual(["99-extra.json"]);
      expect(replay.mismatches.versions.sourceExtractionPromptVersions).toEqual(["old-version"]);
      expect(replay.mismatches.versions.promptVersionMismatch).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
