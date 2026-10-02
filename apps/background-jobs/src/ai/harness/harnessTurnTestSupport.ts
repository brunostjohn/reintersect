import type {
  HarnessV1,
  HarnessV1Prompt,
  HarnessV1PromptTurnOptions,
  HarnessV1Session,
} from "@ai-sdk/harness";
import type { AssistantTranscriptMessageRow } from "@reintersect/database/agentTranscript/prisma";
import type { BuildHarnessOptions, HarnessKind } from "@reintersect/effect/ai/harness";
import type { AiGenerationError } from "@reintersect/effect/errors";
import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnResult } from "@reintersect/effect/services";
import type { InferUIMessageChunk, ToolSet } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { DeclarationSegmentResult } from "#ai/executeDeclaration";
import type { AgentUIMessage } from "#exports/ai/index";
import type { HarnessContextBlock } from "./harnessContext";
import type { BuildHarnessPromptOptions } from "./harnessPrompt";
import type { HarnessTurnServices } from "./harnessReplyStream";
import type { OpenedHarnessTurn } from "./harnessTurnStream";
import type { OpenHarnessTurnError, OpenHarnessTurnOptions } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { HarnessAdapters } from "@reintersect/effect/ai/harness";
import { ResumableStreams } from "@reintersect/effect/services";
import { AiObservabilityTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref, type Scope, Stream } from "effect";
import { prepareReplyMessage } from "#ai/replyMessage";
import { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import { CallDoItScheduling } from "#services/callDoItScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { HarnessSessions } from "#services/harnessSessions";
import { FixtureHarnessAdaptersLive } from "./fixtureHarness";
import { HARNESS_PROVIDERS } from "./harnessCredentials";
import { openFixtureHarnessTurn } from "./harnessFixtureTurn";
import { buildHarnessPrompt } from "./harnessPrompt";
import { readNoSandboxFile } from "./harnessSandboxFiles";
import { seedHarnessConversation } from "./harnessTestFixtures";
import { streamHarnessTurn } from "./harnessTurnStream";

export const CONVERSATION_ID = "harness-turn-conversation";

export const TURN_USER = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

export const TURN_CONTEXT: HarnessContextBlock = {
  text: `${SYSTEM_METADATA_OPEN_TAG}\nThe workspace is Reintersect.\n${SYSTEM_METADATA_CLOSE_TAG}`,
  digest: "context-digest-1",
};

export const FIXTURE_MODELS = { claudeCode: "fixture:echo", codex: "fixture:codex" } as const;

export type AgentUIMessageChunk = InferUIMessageChunk<AgentUIMessage>;

export type OpenTurn = (
  options: OpenHarnessTurnOptions,
) => Effect.Effect<OpenedHarnessTurn, OpenHarnessTurnError, HarnessSessions | Scope.Scope>;

export type AdaptSession = (session: HarnessV1Session) => HarnessV1Session;

export const promptText = (prompt: HarnessV1Prompt) =>
  typeof prompt === "string" ? prompt : JSON.stringify(prompt);

const adaptHarness = (harness: HarnessV1, adapt: AdaptSession): HarnessV1 => ({
  ...harness,
  doStart: (start) => harness.doStart(start).then(adapt),
});

const recordPrompts =
  (prompts: Array<string>): AdaptSession =>
  (session) => ({
    ...session,
    doPromptTurn: (turn: HarnessV1PromptTurnOptions) => {
      prompts.push(promptText(turn.prompt));

      return session.doPromptTurn(turn);
    },
  });

const adaptedAdapters = (adapt: AdaptSession) =>
  Layer.effect(
    HarnessAdapters,
    Effect.gen(function* () {
      const fixture = yield* HarnessAdapters;

      return {
        build: (options: BuildHarnessOptions) =>
          fixture
            .build(options)
            .pipe(
              Effect.map((built) => ({ ...built, harness: adaptHarness(built.harness, adapt) })),
            ),
      };
    }),
  ).pipe(Layer.provide(FixtureHarnessAdaptersLive));

export interface FixtureTurnOptions {
  readonly prompts?: Array<string>;
  readonly secrets?: ReadonlyArray<string>;
  readonly adapt?: AdaptSession;
}

export const fixtureTurn =
  ({
    prompts = [],
    secrets = [],
    adapt = (session) => session,
  }: FixtureTurnOptions = {}): OpenTurn =>
  (options) =>
    openFixtureHarnessTurn(options).pipe(
      Effect.map((turn) => ({
        turn: { ...turn, secrets: [...turn.secrets, ...secrets] },
        readSandboxFile: readNoSandboxFile,
      })),
      Effect.provide(adaptedAdapters((session) => adapt(recordPrompts(prompts)(session)))),
    );

const dbLayer = createAllDbsLayer({ seed: true });

export const TurnTestLayer = Layer.mergeAll(
  dbLayer,
  HarnessSessions.Default.pipe(Layer.provide(dbLayer)),
  ResumableStreams.DefaultWithoutDependencies.pipe(Layer.provideMerge(RedisTestLayer)),
  AiObservabilityTestLayer,
  Layer.succeed(AgentReferenceScheduler, { scheduleBinding: () => Effect.void }),
  Layer.succeed(CallDoItScheduling, { scheduleRelay: () => Effect.void }),
  Layer.succeed(CodingWorkspace, {
    assertTouchedRepositoriesPublished: () => Effect.void,
  } as unknown as CodingWorkspace),
);

type TurnTestServices = Layer.Layer.Success<typeof TurnTestLayer>;

export const recordStreamChunks = (chunks: Array<AgentUIMessageChunk>) =>
  Layer.effect(
    ResumableStreams,
    Effect.map(ResumableStreams, (streams) => {
      const ai = streams.forAI<AgentUIMessage>();

      return {
        ...streams,
        forAI: () => ({
          ...ai,
          create: (
            stream: Stream.Stream<AgentUIMessageChunk, AiGenerationError>,
            streamId?: string,
          ) =>
            ai.create(
              Stream.tap(stream, (chunk) => Effect.sync(() => chunks.push(chunk))),
              streamId,
            ),
        }),
      } as unknown as ResumableStreams;
    }),
  );

export const reachingOnlyTestServices = <A, E>(
  turn: Effect.Effect<A, E, HarnessTurnServices | Scope.Scope>,
) => turn as unknown as Effect.Effect<A, E, TurnTestServices | Scope.Scope>;

export const seedTurnConversation = (kind: HarnessKind) =>
  seedHarnessConversation({
    conversationId: CONVERSATION_ID,
    conversationType: kind,
    modelProvider: HARNESS_PROVIDERS[kind],
    modelId: FIXTURE_MODELS[kind],
  });

export interface RunTurnOptions {
  readonly kind: HarnessKind;
  readonly openTurn: OpenTurn;
  readonly purpose?: AgentConversationPurpose;
  readonly lead?: Pick<BuildHarnessPromptOptions, "prefix" | "fallback">;
  readonly uiMessages?: AgentUIMessage[];
  readonly tools?: ToolSet;
  readonly streamId?: string;
  readonly beforeTurn?: Effect.Effect<unknown, unknown, PrismaService>;
}

const REPLY_EVENTS = {
  where: { conversationId: CONVERSATION_ID, parentId: null, assistantMessageId: { not: null } },
  orderBy: [{ sortPath: "asc" as const }, { id: "asc" as const }],
};

const assembleReply = (row: AssistantTranscriptMessageRow) =>
  Effect.map(assembleAssistantMessageRow(row), (message) => message as AgentUIMessage);

export const loadReplies = Effect.gen(function* () {
  const db = yield* PrismaService;

  const events = yield* db.memberAgentConversationEvent.findMany({
    ...REPLY_EVENTS,
    select: { assistantMessage: { include: assistantTranscriptInclude } },
  });

  return yield* Effect.forEach(
    Array.filterMap(events, ({ assistantMessage }) => Option.fromNullable(assistantMessage)),
    assembleReply,
  );
});

export const loadReplyColumns = Effect.gen(function* () {
  const db = yield* PrismaService;

  const events = yield* db.memberAgentConversationEvent.findMany({
    ...REPLY_EVENTS,
    select: {
      assistantMessage: { select: { id: true, completedAt: true, persistedSteps: true } },
    },
  });

  return Array.filterMap(events, ({ assistantMessage }) => Option.fromNullable(assistantMessage));
});

export const runTurn = (options: RunTurnOptions) =>
  Effect.gen(function* () {
    const sessions = yield* HarnessSessions;
    const db = yield* PrismaService;
    const resumableStreams = yield* ResumableStreams;

    const { kind } = options;
    const streamId = options.streamId ?? createId();
    const modelProvider = HARNESS_PROVIDERS[kind];
    const modelId = FIXTURE_MODELS[kind];
    const uiMessages = options.uiMessages ?? [];
    const turnResult = yield* Ref.make<AgentTurnResult>("declined");
    const streamEnd = yield* Ref.make(Option.none<AgentStreamEnd>());
    const nudgeResult = yield* Ref.make(Option.none<DeclarationSegmentResult>());
    const commitInitiator = yield* Ref.make<string | undefined>(undefined);

    const reply = yield* prepareReplyMessage({
      chatId: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      uiMessages,
      modelProvider,
      modelId,
    });
    const currentReplyMessageId = yield* Ref.make(reply.replyMessageId);
    const prompt = yield* buildHarnessPrompt({
      conversation: {
        id: CONVERSATION_ID,
        memberId: BRUNO_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
      },
      attributeSenders: false,
      cursor: yield* sessions.load(CONVERSATION_ID),
      context: Option.some(TURN_CONTEXT),
      ...options.lead,
    });

    yield* options.beforeTurn ?? Effect.void;
    yield* reachingOnlyTestServices(
      streamHarnessTurn({
        chatId: CONVERSATION_ID,
        streamId,
        memberId: BRUNO_MEMBER_ID,
        kind,
        user: TURN_USER,
        modelProvider,
        modelId,
        purpose: options.purpose ?? "chat",
        uiMessages,
        reply,
        currentReplyMessageId,
        prompt,
        attributeSenders: false,
        commitInitiator,
        coding: {
          conversationId: CONVERSATION_ID,
          attributionMemberId: commitInitiator,
          assistantMessageId: currentReplyMessageId,
        },
        turnResult,
        streamEnd,
        nudgeResult,
        openTurn: options.openTurn({
          conversationId: CONVERSATION_ID,
          user: TURN_USER,
          kind,
          modelId,
          tools: options.tools ?? {},
          instructionsForNewSession: "Work in the sandbox.",
          toolSpecsForNewSession: [],
          streamId,
        }),
      }),
    ).pipe(Effect.scoped);

    const saved = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
      where: { id: reply.replyMessageId },
      include: assistantTranscriptInclude,
    });

    return {
      streamId,
      message: yield* assembleReply(saved),
      completedAt: saved.completedAt,
      persistedSteps: saved.persistedSteps,
      replies: yield* loadReplies,
      prompt,
      end: yield* Ref.get(streamEnd),
      result: yield* Ref.get(turnResult),
      nudge: yield* Ref.get(nudgeResult),
      commitInitiator: yield* Ref.get(commitInitiator),
      stream: yield* resumableStreams.exists(streamId),
      session: yield* sessions.load(CONVERSATION_ID),
    };
  });

export const stepCursors = (chunks: ReadonlyArray<AgentUIMessageChunk>) =>
  Array.filterMap(chunks, (chunk, index) =>
    chunk.type === "data-streamCursor" && chunks[index + 1]?.type === "start-step"
      ? Option.some([chunk.data.messageId, chunk.data.step])
      : Option.none(),
  );

export const cursorsForSteps = (messageId: string, steps: number) =>
  Array.makeBy(steps, (step) => [messageId, step]);

export const partTypes = (message: AgentUIMessage) => message.parts.map(({ type }) => type);

export const textOf = (message: AgentUIMessage) =>
  message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");

export const errorCard = (message: AgentUIMessage) =>
  message.parts.find((part) => part.type === "data-agentError");
