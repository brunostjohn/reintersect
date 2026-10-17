import type { ConversationType, ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { LiveKit, RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { Array, Effect, Layer, Option, pipe } from "effect";
import { vi } from "vitest";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";

const rollout = vi.hoisted(() => ({ enabled: true }));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const effect = await import("effect");

  return {
    ...(await importOriginal<typeof import("@reintersect/effect/services")>()),
    agentHarnessesEnabled: () => effect.Effect.sync(() => rollout.enabled),
  };
});

const AgentLockTestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  Layer.succeed(LiveKit, { sendData: () => Effect.void } as unknown as LiveKit),
);

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const CLAUDE_CODE_MODEL = {
  modelProvider: "AnthropicClaudeCode",
  modelId: "claude-opus-4-5",
} as const;
const CODEX_MODEL = { modelProvider: "OpenAICodex", modelId: "gpt-5.5" } as const;

const notAllowed = (message: string) => ({ _tag: "NotAllowedException", message });

const rolloutOff = (conversationType: ConversationType) =>
  notAllowed(
    `The agent-harnesses rollout flag is off for this member, so a ${conversationType} conversation cannot be created.`,
  );

const setRollout = (enabled: boolean) =>
  Effect.sync(() => {
    rollout.enabled = enabled;
  });

interface SeedAgentConversationOptions {
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly active?: boolean;
}

const seedAgentConversation = Effect.fn("test.seedAgentConversation")(function* ({
  conversationType,
  modelProvider,
  modelId,
  active = false,
}: SeedAgentConversationOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Agent lock fixture",
      conversationType,
      modelProvider,
      modelId,
      state: { create: { ongoingStreamId: active ? createId() : null } },
    },
  });

  return id;
});

const seedQueuedMessage = Effect.fn("test.seedQueuedMessage")(function* (conversationId: string) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      id,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      kind: "Queued",
      status: "Pending",
      content: validParagraphContent,
      position: nextQueuePosition(null),
    },
  });

  return id;
});

const turnArgs = (conversationId: string) => {
  const now = Date.now();

  return {
    conversationId,
    streamId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    startedAt: now + 2500,
    ...CLAUDE_CODE_MODEL,
    userMessage: { id: createId(), content: validParagraphContent },
  };
};

const codexExecuteArgs = (conversationId: string) => {
  const now = Date.now();

  return {
    postId: DECISION_DEMO_POST_ID,
    conversationId,
    participantId: createId(),
    shareId: createId(),
    systemEventId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    streamId: createId(),
    startedAt: now + 2500,
    conversationType: "codex" as const,
    ...CODEX_MODEL,
  };
};

const compactArgs = (conversationId: string) => ({
  conversationId,
  systemEventId: createId(),
  eventId: createUlid(Date.now()),
  participantId: createId(),
});

interface StampedPayload {
  readonly conversationType: ConversationType;
  readonly unlockId: string;
}

const scheduledPayloads = (jobId: "run-generation" | "compact-conversation") =>
  Effect.gen(function* () {
    const jobs = yield* BackgroundJobsTest;

    return pipe(
      yield* jobs.getScheduledJobs,
      Array.filter((job) => job.jobId === jobId),
      Array.map(({ payload }) => payload as StampedPayload),
    );
  });

const releaseLock = (conversationId: string, unlockId: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
  });

describe("[zero.server] agent lock: creating conversations", () => {
  it.effect(
    "creates a harness conversation only while the rollout flag is on",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const refusedId = createId();
        const reintersectId = createId();
        const claudeCodeId = createId();

        yield* setRollout(false);

        const refused = yield* runMutator(aiServerMutators.createConversation, {
          args: { id: refusedId, conversationType: "codex", ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        yield* runMutator(aiServerMutators.createConversation, {
          args: { id: reintersectId, ...CODEX_MODEL },
          ctx: brunoContext,
        });
        yield* setRollout(true);
        yield* runMutator(aiServerMutators.createConversation, {
          args: { id: claudeCodeId, conversationType: "claudeCode", ...CLAUDE_CODE_MODEL },
          ctx: brunoContext,
        });

        const created = yield* db.memberAgentConversation.findMany({
          where: { id: { in: [refusedId, reintersectId, claudeCodeId] } },
          select: { id: true, conversationType: true },
        });

        expect(refused).toMatchObject(rolloutOff("codex"));
        expect(created).toHaveLength(2);
        expect(created).toEqual(
          expect.arrayContaining([
            { id: reintersectId, conversationType: "reintersect" },
            { id: claudeCodeId, conversationType: "claudeCode" },
          ]),
        );
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a harness conversation for another provider's model",
    Effect.fn(
      function* () {
        yield* setRollout(true);

        const failure = yield* runMutator(aiServerMutators.createConversation, {
          args: { id: createId(), conversationType: "claudeCode", ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(failure).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "starts a new harness conversation only while the rollout flag is on and stamps its run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = createId();

        yield* setRollout(false);

        const refused = yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...turnArgs(conversationId), conversationType: "claudeCode" },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const refusedRow = yield* db.memberAgentConversation.findUnique({
          where: { id: conversationId },
        });

        expect(refused).toMatchObject(rolloutOff("claudeCode"));
        expect(refusedRow).toBeNull();
        expect(yield* scheduledPayloads("run-generation")).toStrictEqual([]);

        yield* setRollout(true);
        yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...turnArgs(conversationId), conversationType: "claudeCode" },
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });
        const [payload] = yield* scheduledPayloads("run-generation");

        expect(conversation.conversationType).toBe("claudeCode");
        expect(payload?.conversationType).toBe("claudeCode");

        yield* releaseLock(conversationId, payload?.unlockId ?? "");
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "gates executing a post as a harness agent on the rollout flag and records the agent kind",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const refusedId = createId();
        const conversationId = createId();

        yield* setRollout(false);

        const refused = yield* runMutator(aiServerMutators.executePost, {
          args: codexExecuteArgs(refusedId),
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(refused).toMatchObject(rolloutOff("codex"));
        expect(
          yield* db.memberAgentConversation.findUnique({ where: { id: refusedId } }),
        ).toBeNull();

        yield* setRollout(true);
        yield* runMutator(aiServerMutators.executePost, {
          args: codexExecuteArgs(conversationId),
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });
        const [payload] = yield* scheduledPayloads("run-generation");
        const started = Array.findFirst(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "agent_execute_started",
        ).pipe(Option.getOrUndefined);

        expect(conversation.conversationType).toBe("codex");
        expect(payload?.conversationType).toBe("codex");
        expect(started?.properties).toMatchObject({
          conversation_id: conversationId,
          agent_kind: "codex",
        });

        yield* releaseLock(conversationId, payload?.unlockId ?? "");
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] agent lock: replying in a locked conversation", () => {
  it.effect(
    "replies in an existing harness conversation with the flag off and never changes its agent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedAgentConversation({
          conversationType: "claudeCode",
          ...CLAUDE_CODE_MODEL,
        });

        yield* setRollout(false);

        const switched = yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...turnArgs(conversationId), conversationType: "codex", ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const wrongModel = yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...turnArgs(conversationId), ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        yield* runMutator(aiServerMutators.startGeneration, {
          args: turnArgs(conversationId),
          ctx: brunoContext,
        });

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });
        const payloads = yield* scheduledPayloads("run-generation");

        expect(switched).toMatchObject(
          notAllowed("This conversation is locked to claudeCode and cannot switch to codex."),
        );
        expect(wrongModel).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
        expect(conversation.conversationType).toBe("claudeCode");
        expect(Array.map(payloads, ({ conversationType }) => conversationType)).toStrictEqual([
          "claudeCode",
        ]);

        yield* releaseLock(conversationId, payloads[0]?.unlockId ?? "");
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "steers an active harness run and forwards the requested agent when steering starts a turn",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const activeId = yield* seedAgentConversation({
          conversationType: "codex",
          ...CODEX_MODEL,
          active: true,
        });
        const idleId = yield* seedAgentConversation({
          conversationType: "claudeCode",
          ...CLAUDE_CODE_MODEL,
        });
        const queueRowId = createId();

        yield* runMutator(aiServerMutators.steerGeneration, {
          args: { ...turnArgs(activeId), ...CODEX_MODEL, queueRowId },
          ctx: brunoContext,
        });

        const switched = yield* runMutator(aiServerMutators.steerGeneration, {
          args: { ...turnArgs(idleId), conversationType: "codex", queueRowId: createId() },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const steer = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
          where: { id: queueRowId },
          select: { kind: true },
        });

        expect(steer).toStrictEqual({ kind: "Steer" });
        expect(switched).toMatchObject(
          notAllowed("This conversation is locked to claudeCode and cannot switch to codex."),
        );
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "sends a queued message now on an idle harness conversation only with its agent's model",
    Effect.fn(
      function* () {
        const conversationId = yield* seedAgentConversation({
          conversationType: "claudeCode",
          ...CLAUDE_CODE_MODEL,
        });
        const queuedMessageId = yield* seedQueuedMessage(conversationId);
        const sendNowArgs = {
          ...turnArgs(conversationId),
          queuedMessageId,
          userMessageId: createId(),
        };

        const refused = yield* runMutator(aiServerMutators.sendQueuedMessageNow, {
          args: { ...sendNowArgs, ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        yield* runMutator(aiServerMutators.sendQueuedMessageNow, {
          args: sendNowArgs,
          ctx: brunoContext,
        });

        const payloads = yield* scheduledPayloads("run-generation");

        expect(refused).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
        expect(Array.map(payloads, ({ conversationType }) => conversationType)).toStrictEqual([
          "claudeCode",
        ]);

        yield* releaseLock(conversationId, payloads[0]?.unlockId ?? "");
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "compacts only for an agent that compacts, with its own model, and stamps the job",
    Effect.fn(
      function* () {
        const codexId = yield* seedAgentConversation({
          conversationType: "codex",
          ...CODEX_MODEL,
        });
        const claudeCodeId = yield* seedAgentConversation({
          conversationType: "claudeCode",
          ...CLAUDE_CODE_MODEL,
        });

        const unsupported = yield* runMutator(aiServerMutators.compactConversation, {
          args: { ...compactArgs(codexId), ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);
        const wrongModel = yield* runMutator(aiServerMutators.compactConversation, {
          args: { ...compactArgs(claudeCodeId), ...CODEX_MODEL },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        yield* runMutator(aiServerMutators.compactConversation, {
          args: { ...compactArgs(claudeCodeId), ...CLAUDE_CODE_MODEL },
          ctx: brunoContext,
        });

        const payloads = yield* scheduledPayloads("compact-conversation");

        expect(unsupported).toMatchObject(
          notAllowed("A codex conversation does not support compact."),
        );
        expect(wrongModel).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
        expect(Array.map(payloads, ({ conversationType }) => conversationType)).toStrictEqual([
          "claudeCode",
        ]);

        yield* releaseLock(claudeCodeId, payloads[0]?.unlockId ?? "");
      },
      Effect.provide(AgentLockTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
