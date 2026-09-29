import type { DecisionConversation } from "@reintersect/decisions";
import type { DecisionEvalExpectation } from "#evals/decisions/extraction/assertions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/decisions";
import { Array, ConfigProvider, Effect, Schema } from "effect";
import { replayDecisionExtractionRun } from "#evals/decisions/artifacts/replay";
import { summarizeDecisionExtractionResults } from "#evals/decisions/extraction/corpus";
import {
  decisionEvalGoldGraphs,
  readDecisionEvalFixtures,
  readDecisionEvalGoldGraphs,
} from "#evals/decisions/extraction/fixtureBundles";
import { GoldDecisionGraphSchema } from "#evals/decisions/graph/gold";

const expectation = (expectedOutcome: "decided" | "insufficient") =>
  ({
    expectedOutcome,
    decisionIncludes: [],
    requiredEvidenceIncludes: [],
    requiredActionItems: [],
    forbiddenActionIncludes: [],
    forbiddenOptionIncludes: [],
    expectedActionCount: null,
    requiredReviewTriggerIncludes: [],
    expectedReviewTriggerCount: null,
    requiredOptions: [],
  }) satisfies DecisionEvalExpectation;

const conversation = (name: string) =>
  ({
    schemaVersion: "1",
    conversationId: `conversation-${name}`,
    referenceTime: "2026-08-17T20:00:00.000Z",
    timezone: "UTC",
    anchorMessageId: null,
    title: [{ type: "text", text: "Fixture" }],
    members: [{ memberId: "member-one", displayName: "One" }],
    messages: [
      {
        messageId: `message-${name}`,
        kind: "post",
        authorMemberId: "member-one",
        parentMessageId: null,
        createdAt: "2026-08-17T19:00:00.000Z",
        content: [{ type: "text", text: "We decided to proceed." }],
      },
    ],
  }) satisfies DecisionConversation;

const goldGraph = (name: string) =>
  ({
    decision: {
      statement: "Proceed.",
      sourceMessageIds: [`message-${name}`],
      contributorMemberIds: ["member-one"],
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
  }) satisfies GoldDecisionGraph;

interface WriteBundleOptions {
  root: string;
  name: string;
  fixtureConversation?: DecisionConversation;
  writeConversation?: boolean;
  expectation?: DecisionEvalExpectation;
  goldGraph?: GoldDecisionGraph;
}

const writeBundle = Effect.fn("evals.decisions.test.writeBundle")(function* ({
  root,
  name,
  fixtureConversation,
  writeConversation = true,
  expectation: fixtureExpectation,
  goldGraph: fixtureGoldGraph,
}: WriteBundleOptions) {
  const fileSystem = yield* FileSystem.FileSystem;

  const directory = `${root}/${name}`;
  yield* fileSystem.makeDirectory(directory);
  yield* Effect.when(
    fileSystem.writeFileString(
      `${directory}/conversation.json`,
      JSON.stringify(fixtureConversation ?? conversation(name)),
    ),
    () => writeConversation,
  );
  if (fixtureExpectation !== undefined) {
    yield* fileSystem.writeFileString(
      `${directory}/expectation.json`,
      JSON.stringify(fixtureExpectation),
    );
  }
  if (fixtureGoldGraph !== undefined) {
    yield* fileSystem.writeFileString(
      `${directory}/goldGraph.json`,
      JSON.stringify(fixtureGoldGraph),
    );
  }
});

describe("decision extraction fixture bundles", () => {
  const resource = {
    referenceId: "web:https://example.com/guide",
    kind: "resource",
    provider: "web",
    identifier: "https://example.com/guide",
    url: "https://example.com/guide",
    label: "Guide",
    emoji: null,
    contextLabel: null,
    objectKind: "page",
    state: null,
    linkedToPost: true,
    parts: [
      {
        partId: "body:v1",
        kind: "body",
        author: null,
        bot: false,
        url: null,
        text: "The guide limits requests to ten per minute.",
        truncated: false,
        createdAt: null,
      },
    ],
    coverage: "complete",
    omittedKinds: [],
    capturedAt: "2026-08-17T20:00:00.000Z",
    unavailableReason: null,
  } as const;
  const resourceSource = { referenceId: resource.referenceId, partId: "body:v1" };
  const evidence = {
    key: "limit",
    kind: "metric",
    statement: "Requests are limited.",
    contributorMemberIds: [],
    sourceMessageIds: [],
    resourceSources: [resourceSource],
  } as const;

  it("requires combined sources for gold nodes and message sources for action ownership", () => {
    const valid = { ...goldGraph("resource"), evidence: [evidence] };

    expect(Schema.is(GoldDecisionGraphSchema)(valid)).toBe(true);
    expect(
      Schema.is(GoldDecisionGraphSchema)({
        ...valid,
        evidence: [{ ...evidence, resourceSources: [] }],
      }),
    ).toBe(false);
    expect(
      Schema.is(GoldDecisionGraphSchema)({
        ...valid,
        decision: { ...valid.decision, sourceMessageIds: [] },
      }),
    ).toBe(false);
    expect(
      Schema.is(GoldDecisionGraphSchema)({
        ...valid,
        actionItems: [
          {
            key: "action",
            statement: "Do it",
            ownerMemberId: "member-one",
            ownershipKind: "self_committed",
            dueText: null,
            ownershipSourceMessageIds: [],
            resourceSources: [resourceSource],
          },
        ],
      }),
    ).toBe(false);
  });

  it.scoped("loads resource-only gold and expectations against captured material", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      const name = "01-resource";
      yield* writeBundle({
        root,
        name,
        fixtureConversation: { ...conversation(name), references: [resource] },
        expectation: {
          ...expectation("decided"),
          requiredResourceEvidence: [{ ...resourceSource, statementIncludes: "limited" }],
        },
        goldGraph: { ...goldGraph(name), evidence: [evidence] },
      });
      const fixtures = yield* readDecisionEvalFixtures(root);

      expect(fixtures[0]?.goldGraph?.evidence[0]?.resourceSources).toEqual([resourceSource]);
      expect(fixtures[0]?.expectation.requiredResourceEvidence?.[0]).toMatchObject(resourceSource);
      expect(fixtures[0]?.conversation.references?.[0]?.referenceId).toBe(resource.referenceId);

      yield* fileSystem.writeFileString(
        `${root}/run.json`,
        JSON.stringify({
          summary: { extractionPromptVersion: EXTRACTION_PROMPT_VERSION },
          results: [],
        }),
      );
      const missing = yield* replayDecisionExtractionRun({
        runPath: `${root}/run.json`,
        directory: root,
      });

      expect(missing.results[0]?.evaluation).toMatchObject({
        passed: 0,
        total: 2,
        criticalPassed: 0,
        criticalTotal: 2,
        fixturePassed: false,
      });
      expect(missing.diagnostic.modelCalls).toBe(0);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects gold and required evidence with unknown resource references or parts", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      yield* Effect.forEach(
        [
          { ...resourceSource, referenceId: "web:https://example.com/missing" },
          { ...resourceSource, partId: "missing-part" },
        ],
        (source) =>
          Effect.forEach(["gold", "expectation"] as const, (kind) =>
            Effect.gen(function* () {
              const root = yield* fileSystem.makeTempDirectoryScoped();
              const name = "01-invalid-resource";
              yield* writeBundle({
                root,
                name,
                fixtureConversation: { ...conversation(name), references: [resource] },
                expectation: {
                  ...expectation("decided"),
                  requiredResourceEvidence:
                    kind === "expectation" ? [{ ...source, statementIncludes: "limited" }] : [],
                },
                goldGraph: {
                  ...goldGraph(name),
                  evidence: [
                    { ...evidence, resourceSources: [kind === "gold" ? source : resourceSource] },
                  ],
                },
              });
              const error = yield* readDecisionEvalFixtures(root).pipe(Effect.flip);

              expect(error.message).toContain("resource source does not resolve captured material");
            }),
          ),
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it("summarizes completed execution results with the extraction prompt version", () => {
    const summary = summarizeDecisionExtractionResults([
      {
        fixture: "01-failed.json",
        elapsedMs: 12,
        status: "failed",
        error: "model unavailable",
        evaluation: {
          passed: 0,
          total: 1,
          score: 0,
          criticalPassed: 0,
          criticalTotal: 1,
          fixturePassed: false,
        },
      },
    ]);

    expect(summary.extractionPromptVersion).toBe(EXTRACTION_PROMPT_VERSION);
    expect(summary.fixtures).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.elapsedMs).toBe(12);
  });

  it.scoped("reads complete immediate bundles with stable historical names", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeBundle({
        root,
        name: "01-decided",
        expectation: expectation("decided"),
        goldGraph: goldGraph("01-decided"),
      });
      yield* writeBundle({
        root,
        name: "02-insufficient",
        expectation: expectation("insufficient"),
      });
      yield* fileSystem.writeFileString(`${root}/03-flat.json`, "{}");
      yield* fileSystem.makeDirectory(`${root}/not-numbered`);
      yield* writeBundle({
        root: `${root}/not-numbered`,
        name: "04-nested",
        expectation: expectation("insufficient"),
      });

      const fixtures = yield* readDecisionEvalFixtures(root);
      const goldGraphs = decisionEvalGoldGraphs(fixtures);
      const readGoldGraphs = yield* readDecisionEvalGoldGraphs(root);
      const selectedFixtures = yield* readDecisionEvalFixtures(root).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", "01"]]))),
      );
      const unfilteredGoldGraphs = yield* readDecisionEvalGoldGraphs(root).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", "02"]]))),
      );

      expect(Array.map(fixtures, ({ name }) => name)).toEqual([
        "01-decided.json",
        "02-insufficient.json",
      ]);
      expect(fixtures[0]?.expectation.expectedOutcome).toBe("decided");
      expect(fixtures[0]?.goldGraph).not.toBeNull();
      expect(fixtures[1]?.expectation.expectedOutcome).toBe("insufficient");
      expect(fixtures[1]?.goldGraph).toBeNull();
      expect(Object.keys(goldGraphs)).toEqual(["01-decided.json"]);
      expect(readGoldGraphs).toEqual(goldGraphs);
      expect(unfilteredGoldGraphs).toEqual(goldGraphs);
      expect(Array.map(selectedFixtures, ({ name }) => name)).toEqual(["01-decided.json"]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("requires a conversation file", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeBundle({
        root,
        name: "01-missing-conversation",
        writeConversation: false,
        expectation: expectation("insufficient"),
      });

      const error = yield* readDecisionEvalFixtures(root).pipe(Effect.flip);

      expect(error.message).toContain("conversation.json");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("requires an expectation file", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeBundle({ root, name: "01-missing-expectation" });

      const error = yield* readDecisionEvalFixtures(root).pipe(Effect.flip);

      expect(error.message).toContain("expectation.json");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects semantically invalid conversation fixtures before evaluation", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      const valid = conversation("01-invalid-reference");
      const invalid = {
        ...valid,
        messages: [{ ...valid.messages[0], authorMemberId: "private-missing-member" }],
      } satisfies DecisionConversation;

      yield* writeBundle({
        root,
        name: "01-invalid-reference",
        fixtureConversation: invalid,
        expectation: expectation("insufficient"),
      });

      const error = yield* readDecisionEvalFixtures(root).pipe(Effect.flip);

      expect(error._tag).toBe("EvalCorpusError");
      expect(error.message).toContain("DecisionValidationError");
      expect(error.message).toContain("Unknown member reference");
      expect(error.message).not.toContain("private-missing-member");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("requires gold for a decided fixture", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeBundle({
        root,
        name: "01-missing-gold",
        expectation: expectation("decided"),
      });

      const error = yield* readDecisionEvalFixtures(root).pipe(Effect.flip);

      expect(error.message).toContain("decided fixture requires goldGraph.json");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects gold for an insufficient fixture", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* writeBundle({
        root,
        name: "01-forbidden-gold",
        expectation: expectation("insufficient"),
        goldGraph: goldGraph("01-forbidden-gold"),
      });

      const error = yield* readDecisionEvalFixtures(root).pipe(Effect.flip);

      expect(error.message).toContain("insufficient fixture must not contain goldGraph.json");
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
