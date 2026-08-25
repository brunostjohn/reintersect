import type { GoldDecisionGraph, GraphMatchResponse } from "#evals/decisions/graph/gold";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { rescoreDecisionGraph } from "#evals/decisions/artifacts/rescore";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-rescore",
  referenceTime: "2026-08-18T20:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Rescore" }],
  members: [{ memberId: "member-one", displayName: "One" }],
  messages: [
    {
      messageId: "message-one",
      kind: "post",
      authorMemberId: "member-one",
      parentMessageId: null,
      createdAt: "2026-08-18T19:00:00.000Z",
      content: [{ type: "text", text: "We will proceed." }],
    },
  ],
};

const expectation = {
  expectedOutcome: "decided",
  decisionIncludes: [],
  requiredEvidenceIncludes: [],
  requiredActionItems: [],
  forbiddenActionIncludes: [],
  forbiddenOptionIncludes: [],
  expectedActionCount: null,
  requiredReviewTriggerIncludes: [],
  expectedReviewTriggerCount: null,
  requiredOptions: [],
};

const gold: GoldDecisionGraph = {
  decision: {
    statement: "Proceed.",
    sourceMessageIds: ["message-one"],
    contributorMemberIds: [],
    evidenceKeys: ["evidence-one"],
    goalKeys: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      key: "evidence-one",
      statement: "The team agreed to proceed.",
      sourceMessageIds: ["message-one"],
      contributorMemberIds: [],
      kind: "observation",
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
};

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: conversation.members,
  decision: {
    id: "decision-one",
    statement: "Proceed.",
    sources: [{ messageId: "message-one", quote: null }],
    contributors: [],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: ["prediction-one"],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "prediction-one",
      statement: "The team agreed to proceed.",
      kind: "observation",
      sources: [{ messageId: "message-one", quote: null }],
      contributors: [],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
};

const unexpectedExtraction = {
  ...extraction,
  decision: {
    ...extraction.decision,
    sources: [{ messageId: "message-one", quote: null }],
  },
  evidence: [
    {
      ...extraction.evidence[0],
      sources: [{ messageId: "message-one", quote: null }],
    },
  ],
};

const matches: GraphMatchResponse = {
  decisionEquivalent: true,
  goals: [],
  entities: [],
  evidence: [{ goldKey: "evidence-one", predictedId: "prediction-one" }],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
};

const writeFixture = Effect.fn("rescore.test.writeFixture")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const fixtureDirectory = `${root}/01-rescore-fixture`;
  yield* fileSystem.makeDirectory(fixtureDirectory);
  yield* fileSystem.writeFileString(
    `${fixtureDirectory}/conversation.json`,
    JSON.stringify(conversation),
  );
  yield* fileSystem.writeFileString(
    `${fixtureDirectory}/expectation.json`,
    JSON.stringify(expectation),
  );
  yield* fileSystem.writeFileString(`${fixtureDirectory}/goldGraph.json`, JSON.stringify(gold));
  const unexpectedFixtureDirectory = `${root}/02-unexpected-fixture`;
  yield* fileSystem.makeDirectory(unexpectedFixtureDirectory);
  yield* fileSystem.writeFileString(
    `${unexpectedFixtureDirectory}/conversation.json`,
    JSON.stringify(conversation),
  );
  yield* fileSystem.writeFileString(
    `${unexpectedFixtureDirectory}/expectation.json`,
    JSON.stringify(expectation),
  );
  yield* fileSystem.writeFileString(
    `${unexpectedFixtureDirectory}/goldGraph.json`,
    JSON.stringify(gold),
  );
});

const writeArtifacts = Effect.fn("rescore.test.writeArtifacts")(function* ({
  root,
  includeUnexpectedResult = false,
  savedExtraction,
  savedMatches,
}: {
  root: string;
  includeUnexpectedResult?: boolean;
  savedExtraction?: typeof extraction;
  savedMatches?: GraphMatchResponse;
}) {
  const fileSystem = yield* FileSystem.FileSystem;
  yield* fileSystem.writeFileString(
    `${root}/run.json`,
    JSON.stringify({
      profile: "candidate",
      selectedFixtureNames: ["01-rescore-fixture.json"],
      extractionPromptVersion: "test-extraction",
      extractionModel: "test-extraction-model",
      extractionReasoningEffort: "medium",
      results: [
        {
          fixture: "01-rescore-fixture.json",
          status: "completed",
          model: "test-extraction-model",
          extraction: savedExtraction ?? extraction,
        },
        ...(includeUnexpectedResult
          ? [
              {
                fixture: "02-unexpected-fixture.json",
                status: "completed",
                model: "test-extraction-model",
                extraction: unexpectedExtraction,
              },
            ]
          : []),
      ],
    }),
  );
  yield* fileSystem.writeFileString(
    `${root}/rejudge.json`,
    JSON.stringify({
      summary: {
        judgeModel: "test-judge-model",
        judgePromptVersion: "test-judge",
        judgeReasoningEffort: "high",
      },
      results: [
        {
          fixture: "01-rescore-fixture.json",
          status: "scored",
          judgeModel: "test-judge-model",
          judgePromptVersion: "test-judge",
          judgeReasoningEffort: "high",
          matches: savedMatches ?? matches,
        },
        ...(includeUnexpectedResult
          ? [
              {
                fixture: "02-unexpected-fixture.json",
                status: "scored",
                judgeModel: "test-judge-model",
                judgePromptVersion: "test-judge",
                judgeReasoningEffort: "high",
                matches,
              },
            ]
          : []),
      ],
    }),
  );
});

const runRescore = (root: string) =>
  rescoreDecisionGraph({
    runPath: `${root}/run.json`,
    rejudgePath: `${root}/rejudge.json`,
    directory: root,
  }).pipe(Effect.provide(BunContext.layer));

describe("rescoreDecisionGraph", () => {
  it.scoped("rescoring is zero-model and preserves valid stored matches", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeArtifacts({ root });

      const result = yield* runRescore(root);

      expect(result.mode).toBe("rescore-graph");
      expect(result.diagnostic).toEqual({
        modelCalls: 0,
        semanticAlignmentsRevalidated: false,
      });
      expect(result.profile).toBe("candidate");
      expect(result.selectedFixtureNames).toEqual(["01-rescore-fixture.json"]);
      expect(result.summary.scoredFixtures).toBe(1);
      expect(result.summary.expectedFixtures).toBe(1);
      expect(result.summary.decisionAccuracy).toBe(1);
      expect(result.summary.staleFixtures).toBe(0);
      expect(result.results[0]?.status).toBe("scored");
      expect(result.sourceExtractionPromptVersion).toBe("test-extraction");
      expect(result.sourceJudgePromptVersion).toBe("test-judge");
      expect(result.sourceJudgeReasoningEffort).toBe("high");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("marks unknown gold keys stale instead of filtering them", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeArtifacts({
        root,
        savedMatches: {
          ...matches,
          evidence: [{ goldKey: "removed-key", predictedId: "prediction-one" }],
        },
      });

      const result = yield* runRescore(root);

      expect(result.summary.scoredFixtures).toBe(0);
      expect(result.results[0]).toMatchObject({ status: "stale" });
      expect(result.results[0]?.status === "stale" && result.results[0].issues).toContain(
        'evidence: unknown gold key "removed-key"',
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("excludes results outside the stored fixture set from protected metrics", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeArtifacts({ root, includeUnexpectedResult: true });

      const result = yield* runRescore(root);

      expect(result.summary.expectedFixtures).toBe(1);
      expect(result.summary.scoredFixtures).toBe(1);
      expect(result.summary.decisionAccuracy).toBe(1);
      expect(result.summary.staleFixtures).toBe(1);
      expect(result.fixtureMismatches.unexpectedInRun).toEqual(["02-unexpected-fixture.json"]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("marks unknown predicted IDs and changed IDs stale", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* writeArtifacts({
        root,
        savedMatches: {
          ...matches,
          evidence: [{ goldKey: "evidence-one", predictedId: "old-prediction" }],
        },
      });

      const result = yield* runRescore(root);

      expect(result.summary.staleFixtures).toBe(1);
      expect(result.results[0]).toMatchObject({ status: "stale" });
      expect(result.results[0]?.status === "stale" && result.results[0].issues).toContain(
        'evidence: unknown predicted id "old-prediction"',
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("keeps unjudged, judge-failed, and not-decided fixtures visible", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeFixture(root);
      yield* fileSystem.writeFileString(
        `${root}/run.json`,
        JSON.stringify({
          results: [
            {
              fixture: "01-rescore-fixture.json",
              status: "invalid",
            },
          ],
        }),
      );
      yield* fileSystem.writeFileString(
        `${root}/rejudge.json`,
        JSON.stringify({
          results: [
            {
              fixture: "01-rescore-fixture.json",
              status: "judgeFailed",
              error: "stored failure",
            },
          ],
        }),
      );

      const result = yield* runRescore(root);

      expect(result.summary.notDecidedFixtures).toBe(1);
      expect(result.summary.expectedFixtures).toBe(1);
      expect(result.summary.invalidOutputs).toBe(1);
      expect(result.summary.decisionAccuracy).toBe(0);
      expect(result.results[0]).toMatchObject({ status: "notDecided" });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
