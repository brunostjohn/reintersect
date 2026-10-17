import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  type ConversationType,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  type ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { makeUserModelCredentialsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { at, createAllDbsLayer, seedConversation } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { beforeEach, vi } from "vitest";
import { startCircleRun } from "#circleAgent/runWrite";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import {
  AgentRunAgentUnavailableError,
  AgentRunModelUnavailableError,
  AgentWriteAccessLostError,
  type AgentWriteTurn,
} from "#circleAgent/writeTypes";
import { AddJobError } from "#exports/errors/index";

const rollout = vi.hoisted(() => ({ enabled: true }));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const effect = await import("effect");

  return {
    ...(await importOriginal<typeof import("@reintersect/effect/services")>()),
    agentHarnessesEnabled: () => effect.Effect.sync(() => rollout.enabled),
  };
});

const setRollout = (enabled: boolean) =>
  Effect.sync(() => {
    rollout.enabled = enabled;
  });

beforeEach(() => {
  rollout.enabled = true;
});

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const FIXTURE_MODEL_ID = "fixture:echo";

const FIXTURE_ACCOUNT_EMAIL = "fixture@reintersect.dev";

const BRIEF = "Draft the incident timeline.\n\nFile it in Linear.";

interface MutexCall {
  readonly operation: "lock" | "passLock" | "unlock";
  readonly conversationId: string;
  readonly unlockId?: string;
}

interface GenerationCall {
  readonly chatId: string;
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly unlockId: string;
}

interface RunTestRefs {
  readonly mutex: Ref.Ref<ReadonlyArray<MutexCall>>;
  readonly generations: Ref.Ref<ReadonlyArray<GenerationCall>>;
}

interface RunTestLayerOptions {
  readonly refs: RunTestRefs;
  readonly failGeneration?: boolean;
}

const runTestLayer = ({ refs, failGeneration = false }: RunTestLayerOptions) => {
  const recordMutex = (call: MutexCall) => Ref.update(refs.mutex, Array.append(call));
  const generationFailure = new AddJobError({
    jobId: "run-generation",
    originalError: Option.none(),
  });

  return Layer.mergeAll(
    Layer.succeed(RedisClientService, {
      get: () => Effect.succeed(null),
      set: () => Effect.succeed(true),
      synchronizedMutex: (conversationId: string, options?: { readonly unlockId?: string }) => ({
        unsafeLock: recordMutex({ operation: "lock", conversationId }),
        passLock: (unlockId: string) =>
          recordMutex({ operation: "passLock", conversationId, unlockId }),
        unlock: recordMutex({ operation: "unlock", conversationId, unlockId: options?.unlockId }),
      }),
    } as never),
    makeUserModelCredentialsTestLayer({ hasCredentials: false }),
    KeyValueStore.layerMemory,
    Layer.succeed(CircleAgentScheduling, {
      scheduleRunGeneration: ({ chatId, conversationType, modelProvider, modelId, unlockId }) =>
        Ref.update(
          refs.generations,
          Array.append({ chatId, conversationType, modelProvider, modelId, unlockId }),
        ).pipe(
          Effect.andThen(Effect.when(Effect.fail(generationFailure), () => failGeneration)),
          Effect.asVoid,
        ),
      scheduleDecisionGathering: () => Effect.die("decision gathering is not expected"),
      scheduleReplyFollowUps: () => Effect.die("reply follow-ups are not expected"),
      scheduleBindPostResources: () => Effect.die("resource binding is not expected"),
      scheduleTurnAfterBusyThread: () => Effect.die("a turn retry is not expected"),
    }),
  );
};

const withFixtureModels = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["AGENT_FIXTURE_MODELS", "true"],
      ["IN_PLAYWRIGHT", "true"],
    ]),
  ).pipe(ConfigProvider.orElse(() => ConfigProvider.fromEnv())),
);

const makeRefs = Effect.gen(function* () {
  const mutex = yield* Ref.make<ReadonlyArray<MutexCall>>([]);
  const generations = yield* Ref.make<ReadonlyArray<GenerationCall>>([]);

  return { mutex, generations } satisfies RunTestRefs;
});

interface SeedModelOptions {
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
}

const seedModel = Effect.fn("test.seedModel")(function* ({
  modelProvider,
  modelId,
}: SeedModelOptions) {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({
    memberId: FABIA_MEMBER_ID,
    lastMessageAt: at(0),
  });

  yield* db.memberAgentConversation.update({
    where: { id: conversationId },
    data: { modelId, modelProvider },
  });
});

const seedFixtureModel = seedModel({
  modelProvider: "AnthropicClaudeCode",
  modelId: FIXTURE_MODEL_ID,
});

const turnFor = (): AgentWriteTurn => ({
  agentReplyId: createId(),
  decisionRunId: createId(),
  postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
  resultDecisionId: createId(),
  runConversationId: createId(),
  sourceReplyId: null,
  threadRootId: null,
});

const executeStartedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return Array.filter(
    yield* posthog.getCapturedEvents,
    ({ event }) => event === "agent_execute_started",
  );
});

const disconnectAllHandsCopy = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: {
          kind: "reintersect",
          role: "peer",
          status: "disconnected",
          teamId: ALL_HANDS_TEAM_ID,
          displayName: "Acme",
        },
      },
    },
  });
});

const hideAllHandsFromFabia = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMember.updateMany({
    where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
    data: { disabled: true },
  });
});

const TestDbLayer = createAllDbsLayer({ seed: true });

describe("startCircleRun", () => {
  it.effect(
    "starts an execute run owned by the member with its timeline row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedFixtureModel;
        yield* startCircleRun({ turn, member: fabia, brief: BRIEF, agent: "reintersect" }).pipe(
          Effect.provide(runTestLayer({ refs })),
        );

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: turn.runConversationId },
          include: { state: true },
        });
        const timelineRow = yield* db.teamMessageBoardPostEvent.findFirst({
          where: { agentConversationId: turn.runConversationId, kind: "agentExecutionStarted" },
        });
        const systemEvent = yield* db.memberAgentConversationSystemEvent.findFirstOrThrow({
          where: { conversationId: turn.runConversationId },
        });
        const generations = yield* Ref.get(refs.generations);
        const locks = Array.filter(yield* Ref.get(refs.mutex), (call) => call.operation === "lock");

        expect(conversation).toMatchObject({
          purpose: "execute",
          conversationType: "reintersect",
          memberId: FABIA_MEMBER_ID,
          initiatedFromPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          modelId: FIXTURE_MODEL_ID,
          state: { hasError: false },
        });
        expect(timelineRow?.actorMemberId).toBe(FABIA_MEMBER_ID);
        expect(systemEvent.data).toMatchObject({
          note: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Requested by mentioning Reintersect in this conversation.",
                  },
                ],
              },
              {
                type: "paragraph",
                content: [{ type: "text", text: "Draft the incident timeline." }],
              },
              { type: "paragraph", content: [{ type: "text", text: "File it in Linear." }] },
            ],
          },
        });
        expect(
          Array.map(generations, ({ chatId, conversationType }) => ({ chatId, conversationType })),
        ).toStrictEqual([{ chatId: turn.runConversationId, conversationType: "reintersect" }]);
        expect(locks).toStrictEqual([
          { operation: "lock", conversationId: turn.runConversationId },
        ]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "captures the start once with the circle agent origin",
    () =>
      Effect.gen(function* () {
        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedFixtureModel;
        yield* startCircleRun({ turn, member: fabia, brief: BRIEF, agent: "reintersect" }).pipe(
          Effect.provide(runTestLayer({ refs })),
        );

        const events = yield* executeStartedEvents;

        expect(events).toHaveLength(1);
        expect(events[0]?.distinctId).toBe(FABIA_USER_ID);
        expect(events[0]?.properties).toMatchObject({
          conversation_id: turn.runConversationId,
          post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          target_circle_id: ALL_HANDS_TEAM_ID,
          origin: "circle_agent",
          agent_kind: "reintersect",
        });
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing when a previous attempt already created the run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();
        const start = startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "reintersect",
        }).pipe(Effect.provide(runTestLayer({ refs })));

        yield* seedFixtureModel;
        yield* start;
        yield* start;

        const timelineRows = yield* db.teamMessageBoardPostEvent.findMany({
          where: { agentConversationId: turn.runConversationId },
        });

        expect(yield* Ref.get(refs.generations)).toHaveLength(1);
        expect(timelineRows).toHaveLength(1);
        expect(yield* executeStartedEvents).toHaveLength(1);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "fails with model unavailable when the member has no model",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* db.memberAgentConversation.updateMany({
          where: { memberId: FABIA_MEMBER_ID },
          data: { modelId: null, modelProvider: null },
        });

        const result = yield* startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "reintersect",
        }).pipe(Effect.provide(runTestLayer({ refs })), Effect.exit);
        const conversation = yield* db.memberAgentConversation.findUnique({
          where: { id: turn.runConversationId },
        });

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentRunModelUnavailableError({ memberId: FABIA_MEMBER_ID, reason: "no_model" }),
          ),
        );
        expect(conversation).toBeNull();
        expect(yield* Ref.get(refs.mutex)).toStrictEqual([]);
        expect(yield* Ref.get(refs.generations)).toStrictEqual([]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "marks the run and releases the lock when generation cannot be scheduled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedFixtureModel;
        yield* startCircleRun({ turn, member: fabia, brief: BRIEF, agent: "reintersect" }).pipe(
          Effect.provide(runTestLayer({ refs, failGeneration: true })),
        );

        const conversation = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: turn.runConversationId },
          select: { generationRequestedAt: true, hasError: true },
        });
        const [generation] = yield* Ref.get(refs.generations);
        const unlocks = Array.filter(
          yield* Ref.get(refs.mutex),
          (call) => call.operation === "unlock",
        );

        expect(conversation).toStrictEqual({ generationRequestedAt: null, hasError: true });
        expect(unlocks).toStrictEqual([
          {
            operation: "unlock",
            conversationId: turn.runConversationId,
            unlockId: generation?.unlockId,
          },
        ]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts the run when analytics capture fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedFixtureModel;
        yield* posthog.failCaptures;
        yield* startCircleRun({ turn, member: fabia, brief: BRIEF, agent: "reintersect" }).pipe(
          Effect.provide(runTestLayer({ refs })),
        );

        const state = yield* db.memberAgentConversationState.findUnique({
          where: { id: turn.runConversationId },
        });

        expect(state?.hasError).toBe(false);
        expect(yield* Ref.get(refs.generations)).toHaveLength(1);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect.each([
    { case: "the member can no longer see the conversation", loseAccess: hideAllHandsFromFabia },
    { case: "the circle is a read-only connected copy", loseAccess: disconnectAllHandsCopy },
  ])(
    "fails with access lost and releases the lock when $case",
    ({ loseAccess }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedFixtureModel;
        yield* loseAccess;

        const result = yield* startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "reintersect",
        }).pipe(Effect.provide(runTestLayer({ refs })), Effect.exit);
        const conversation = yield* db.memberAgentConversation.findUnique({
          where: { id: turn.runConversationId },
        });

        expect(result).toStrictEqual(
          Exit.fail(
            new AgentWriteAccessLostError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              memberId: FABIA_MEMBER_ID,
            }),
          ),
        );
        expect(conversation).toBeNull();
        expect(Array.map(yield* Ref.get(refs.mutex), ({ operation }) => operation)).toStrictEqual([
          "lock",
          "passLock",
          "unlock",
        ]);
        expect(yield* Ref.get(refs.generations)).toStrictEqual([]);
        expect(yield* executeStartedEvents).toStrictEqual([]);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );
});

const NAMED_AGENTS = [
  { agent: "claudeCode", modelProvider: "AnthropicClaudeCode", modelId: FIXTURE_MODEL_ID },
  { agent: "codex", modelProvider: "OpenAICodex", modelId: "fixture:codex" },
] as const;

interface NothingStartedOptions {
  readonly refs: RunTestRefs;
  readonly turn: AgentWriteTurn;
}

const expectNothingStarted = Effect.fn("test.expectNothingStarted")(function* ({
  refs,
  turn,
}: NothingStartedOptions) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: turn.runConversationId },
  });

  expect(conversation).toBeNull();
  expect(yield* Ref.get(refs.mutex)).toStrictEqual([]);
  expect(yield* Ref.get(refs.generations)).toStrictEqual([]);
  expect(yield* executeStartedEvents).toStrictEqual([]);
});

const agentUnavailable = (
  agent: AgentRunAgentUnavailableError["agent"],
  reason: AgentRunAgentUnavailableError["reason"],
) => Exit.fail(new AgentRunAgentUnavailableError({ memberId: FABIA_MEMBER_ID, agent, reason }));

describe("startCircleRun for an agent the member named", () => {
  it.effect.each(NAMED_AGENTS)(
    "stamps $agent on the run, its generation and its start event",
    ({ agent, modelProvider, modelId }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedModel({ modelProvider, modelId });
        yield* startCircleRun({ turn, member: fabia, brief: BRIEF, agent }).pipe(
          Effect.provide(runTestLayer({ refs })),
        );

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: turn.runConversationId },
          select: { purpose: true, conversationType: true, modelProvider: true, modelId: true },
        });
        const generations = yield* Ref.get(refs.generations);
        const events = yield* executeStartedEvents;

        expect(conversation).toStrictEqual({
          purpose: "execute",
          conversationType: agent,
          modelProvider,
          modelId,
        });
        expect(generations).toStrictEqual([
          {
            chatId: turn.runConversationId,
            conversationType: agent,
            modelProvider,
            modelId,
            unlockId: expect.any(String),
          },
        ]);
        expect(events).toHaveLength(1);
        expect(events[0]?.properties).toMatchObject({
          conversation_id: turn.runConversationId,
          origin: "circle_agent",
          agent_kind: agent,
        });
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts nothing and names the agent when the rollout flag is off",
    () =>
      Effect.gen(function* () {
        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* setRollout(false);
        yield* seedModel({ modelProvider: "OpenAICodex", modelId: "fixture:codex" });

        const result = yield* startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "codex",
        }).pipe(Effect.provide(runTestLayer({ refs })), Effect.exit);

        expect(result).toStrictEqual(agentUnavailable("codex", "not_enabled"));
        yield* expectNothingStarted({ refs, turn });
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts nothing and names the agent when the member has not connected it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* db.memberAgentConversation.updateMany({
          where: { memberId: FABIA_MEMBER_ID, modelProvider: "OpenAICodex" },
          data: { modelId: null, modelProvider: null },
        });

        const result = yield* startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "codex",
        }).pipe(Effect.provide(runTestLayer({ refs })), Effect.exit);

        expect(result).toStrictEqual(agentUnavailable("codex", "not_connected"));
        yield* expectNothingStarted({ refs, turn });
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts nothing and names the agent when the member must sign in to it again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();
        const refreshFailedAt = at(0);

        yield* seedFixtureModel;
        yield* db.thirdPartyModelAuth.upsert({
          where: {
            userId_provider_providerAccountId: {
              userId: FABIA_USER_ID,
              provider: "AnthropicClaudeCode",
              providerAccountId: FIXTURE_ACCOUNT_EMAIL,
            },
          },
          create: {
            userId: FABIA_USER_ID,
            provider: "AnthropicClaudeCode",
            providerAccountId: FIXTURE_ACCOUNT_EMAIL,
            refreshFailedAt,
          },
          update: { refreshFailedAt },
        });

        const result = yield* startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "claudeCode",
        }).pipe(Effect.provide(runTestLayer({ refs })), Effect.exit);

        expect(result).toStrictEqual(agentUnavailable("claudeCode", "signed_out"));
        yield* expectNothingStarted({ refs, turn });
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts nothing and names the agent when its remembered model is gone",
    () =>
      Effect.gen(function* () {
        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* seedModel({ modelProvider: "OpenAICodex", modelId: "fixture:retired" });

        const result = yield* startCircleRun({
          turn,
          member: fabia,
          brief: BRIEF,
          agent: "codex",
        }).pipe(Effect.provide(runTestLayer({ refs })), Effect.exit);

        expect(result).toStrictEqual(agentUnavailable("codex", "model_unavailable"));
        yield* expectNothingStarted({ refs, turn });
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "starts a Reintersect run whatever the rollout flag says",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const refs = yield* makeRefs;
        const turn = turnFor();

        yield* setRollout(false);
        yield* seedFixtureModel;
        yield* startCircleRun({ turn, member: fabia, brief: BRIEF, agent: "reintersect" }).pipe(
          Effect.provide(runTestLayer({ refs })),
        );

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: turn.runConversationId },
          select: { conversationType: true },
        });

        expect(conversation.conversationType).toBe("reintersect");
        expect(yield* Ref.get(refs.generations)).toHaveLength(1);
      }).pipe(withFixtureModels, Effect.provide(TestDbLayer)),
    { timeout: 30_000 },
  );
});
