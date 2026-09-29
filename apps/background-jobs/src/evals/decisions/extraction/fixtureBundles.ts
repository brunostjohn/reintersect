import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import {
  type DecisionConversation,
  DecisionConversationSchema,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { Array, Effect, Option } from "effect";
import {
  EvalCorpusError,
  readAllNumberedFixtureDirectories,
  readJsonFixture,
  readNumberedFixtureDirectories,
} from "#evals/corpus";
import { DecisionEvalExpectationsSchema } from "#evals/decisions/extraction/assertions";
import { mapDecisionFixtureIdentifiers } from "#evals/decisions/extraction/identifierMapping";
import { GoldDecisionGraphSchema } from "#evals/decisions/graph/gold";

const MAX_PRODUCTION_REPLY_DEPTH = 2;

const replyDepthViolations = (conversation: DecisionConversation) => {
  const parents = new Map(
    Array.map(conversation.messages, (message) => [message.messageId, message.parentMessageId]),
  );
  const depthOf = (messageId: string, depth = 0): number => {
    const parent = parents.get(messageId) ?? null;

    return parent === null || depth > conversation.messages.length
      ? depth
      : depthOf(parent, depth + 1);
  };

  return Array.filterMap(conversation.messages, (message) =>
    depthOf(message.messageId) > MAX_PRODUCTION_REPLY_DEPTH
      ? Option.some(message.messageId)
      : Option.none(),
  );
};

const readDecisionEvalFixture = Effect.fn("evals.decisions.extraction.readFixture")(function* (
  fixtureDirectory: string,
  name: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const decodedConversation = yield* readJsonFixture(
    path.join(fixtureDirectory, "conversation.json"),
    DecisionConversationSchema,
  );
  const { conversation } = yield* prepareDecisionConversation(decodedConversation);
  const deepMessages = replyDepthViolations(conversation);

  if (Array.isNonEmptyReadonlyArray(deepMessages)) {
    return yield* new EvalCorpusError({
      message: `${name}: reply depth exceeds the production two-level constraint at ${Array.join(deepMessages, ", ")}`,
    });
  }
  const expectation = yield* readJsonFixture(
    path.join(fixtureDirectory, "expectation.json"),
    DecisionEvalExpectationsSchema.value,
  );
  const goldGraphPath = path.join(fixtureDirectory, "goldGraph.json");
  const goldGraphExists = yield* fileSystem.exists(goldGraphPath);

  if (expectation.expectedOutcome === "decided" && !goldGraphExists) {
    return yield* new EvalCorpusError({
      message: `${name}: decided fixture requires goldGraph.json`,
    });
  }
  if (expectation.expectedOutcome === "insufficient" && goldGraphExists) {
    return yield* new EvalCorpusError({
      message: `${name}: insufficient fixture must not contain goldGraph.json`,
    });
  }

  const goldGraph = yield* Effect.if(goldGraphExists, {
    onFalse: () => Effect.succeed(null),
    onTrue: () => readJsonFixture(goldGraphPath, GoldDecisionGraphSchema),
  });
  const goldNodes =
    goldGraph === null
      ? []
      : [
          goldGraph.decision,
          ...goldGraph.goals,
          ...goldGraph.entities,
          ...goldGraph.evidence,
          ...goldGraph.options,
          ...goldGraph.reviewTriggers,
          ...goldGraph.unresolvedQuestions,
        ];
  const resourceSources = [
    ...(expectation.requiredResourceEvidence ?? []),
    ...Array.flatMap(goldNodes, (node) => node.resourceSources ?? []),
  ];

  if (
    Array.some(
      resourceSources,
      (source) =>
        !Array.some(
          conversation.references ?? [],
          (reference) =>
            reference.kind === "resource" &&
            reference.referenceId === source.referenceId &&
            Array.some(
              reference.parts,
              (part) => part.partId === source.partId && part.text.trim().length > 0,
            ),
        ),
    )
  ) {
    return yield* new EvalCorpusError({
      message: `${name}: resource source does not resolve captured material`,
    });
  }

  const messageSources = [
    ...Array.flatMap(goldNodes, (node) => node.sourceMessageIds),
    ...Array.flatMap(goldGraph?.actionItems ?? [], (node) => node.ownershipSourceMessageIds),
  ];

  if (
    Array.some(
      messageSources,
      (messageId) =>
        !Array.some(conversation.messages, (message) => message.messageId === messageId),
    )
  ) {
    return yield* new EvalCorpusError({
      message: `${name}: gold message source does not resolve a conversation message`,
    });
  }

  return {
    name,
    ...mapDecisionFixtureIdentifiers({ name, conversation, expectation, goldGraph }),
  } satisfies DecisionEvalFixture;
});

const fixtureValues = <A>(fixtures: ReadonlyArray<{ readonly value: A }>) =>
  Array.map(fixtures, ({ value }) => value);

export const readDecisionEvalFixtures = Effect.fn("evals.decisions.extraction.readFixtures")(
  (directory: string) =>
    readNumberedFixtureDirectories(directory, readDecisionEvalFixture).pipe(
      Effect.map(fixtureValues),
    ),
);

export const decisionEvalGoldGraphs = (fixtures: ReadonlyArray<DecisionEvalFixture>) =>
  Object.fromEntries(
    Array.filterMap(fixtures, ({ name, goldGraph }) =>
      Option.fromNullable(goldGraph).pipe(Option.map((graph) => [name, graph] as const)),
    ),
  );

export const decisionEvalCorpusHash = (fixtures: ReadonlyArray<DecisionEvalFixture>) =>
  createHash("sha256").update(JSON.stringify(fixtures)).digest("hex");

export const readDecisionEvalGoldGraphs = Effect.fn("evals.decisions.extraction.readGoldGraphs")(
  (directory: string) =>
    readAllNumberedFixtureDirectories(directory, readDecisionEvalFixture).pipe(
      Effect.map(fixtureValues),
      Effect.map(decisionEvalGoldGraphs),
    ),
);
