import type { LimitedAgentTurnResumePayload } from "#services/agentTurnResumeScheduling";
import { createId } from "@paralleldrive/cuid2";
import { agentConversationWritableBy, PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { ResumeLimitedAgentTurnDefinition } from "#jobDefinitions/resumeLimitedAgentTurn";
import { implementJob } from "#lib/jobs/index";
import { assertAgentWritesAllowed } from "#services/agentWriteGate";
import { GenerationScheduler } from "#services/generationScheduling";

class LimitedTurnResumeBusyError extends Schema.TaggedError<LimitedTurnResumeBusyError>()(
  "LimitedTurnResumeBusyError",
  { conversationId: Schema.String },
) {}

const LimitedReplyCard = Schema.Struct({
  type: Schema.Literal("data-agentError"),
  data: Schema.Struct({
    kind: Schema.Literal("provider-usage-limit"),
    phase: Schema.Literal("failed"),
  }),
});

const loadResumableConversation = Effect.fn("jobs.resumeLimitedAgentTurn.load")(function* ({
  conversationId,
  memberId,
  assistantMessageId,
}: LimitedAgentTurnResumePayload) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: memberId },
    select: { deactivated: true, organizationId: true, userId: true },
  });

  if (member === null || member.deactivated) return Option.none();

  const conversation = yield* db.memberAgentConversation.findFirst({
    where: {
      id: conversationId,
      organizationId: member.organizationId,
      AND: [
        agentConversationWritableBy({
          memberId,
          orgId: member.organizationId,
          userId: member.userId,
        }),
      ],
    },
    select: {
      ...conversationTurnStateSelect,
      conversationType: true,
      modelProvider: true,
      modelId: true,
      reasoningEffort: true,
    },
  });
  const idle = Option.filter(Option.fromNullable(conversation), (row) => {
    const { ongoingStreamId, generationRequestedAt } = conversationTurnState(row);

    return ongoingStreamId === null && generationRequestedAt === null;
  });
  const latest = yield* db.memberAgentConversationEvent.findFirst({
    where: { conversationId, parentId: null },
    orderBy: [{ sortPath: "desc" }, { id: "desc" }],
    select: { assistantMessageId: true },
  });
  const cards = yield* db.memberAgentConversationAssistantSegment.findMany({
    where: { conversationId, assistantMessageId, kind: "error" },
    select: { part: true },
  });

  const stillLimited = Array.some(cards, ({ part }) =>
    Option.isSome(Schema.decodeUnknownOption(LimitedReplyCard)(part)),
  );

  return idle.pipe(
    Option.filter(() => stillLimited && latest?.assistantMessageId === assistantMessageId),
    Option.flatMap((row) =>
      Option.all({
        conversationType: Option.some(row.conversationType),
        modelProvider: Option.fromNullable(row.modelProvider),
        modelId: Option.fromNullable(row.modelId),
        reasoningEffort: Option.some(row.reasoningEffort ?? undefined),
      }),
    ),
  );
});

export const ResumeLimitedAgentTurn = implementJob(ResumeLimitedAgentTurnDefinition, {
  run: Effect.fn("jobs.resumeLimitedAgentTurn")(function* (payload) {
    const redis = yield* RedisClientService;
    const generations = yield* GenerationScheduler;

    const { conversationId, memberId } = payload;

    yield* Effect.annotateCurrentSpan({ "gen_ai.conversation.id": conversationId });
    yield* assertAgentWritesAllowed;

    const resumable = yield* loadResumableConversation(payload);

    if (Option.isNone(resumable)) {
      return yield* Effect.logInfo("Skipped resuming an agent reply the member moved past", {
        conversationId,
      });
    }

    const mutex = redis.synchronizedMutex(conversationId);

    yield* mutex.unsafeLock.pipe(
      Effect.catchTag("MutexLockAlreadyHeldError", () =>
        Effect.fail(new LimitedTurnResumeBusyError({ conversationId })),
      ),
    );

    const streamId = createId();
    const unlockId = createId();
    const requestedAt = new Date(yield* Clock.currentTimeMillis);

    yield* Effect.gen(function* () {
      yield* mutex.passLock(unlockId);
      yield* updateConversationState({
        conversationId,
        data: {
          generationRequestedAt: requestedAt,
          generationRequestedById: memberId,
          hasError: false,
        },
      });
      yield* generations.resumeGeneration({
        ...resumable.value,
        chatId: conversationId,
        memberId,
        streamId,
        unlockId,
      });
    }).pipe(
      Effect.onError(() =>
        Effect.all([
          updateConversationState({
            conversationId,
            where: { ongoingStreamId: null },
            data: { generationRequestedAt: null },
          }).pipe(Effect.ignore),
          mutex.unlock.pipe(Effect.ignore),
          redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
        ]),
      ),
    );

    yield* Effect.logInfo("Resumed an agent reply after its account limit reset", {
      conversationId,
      streamId,
    });
  }),
});
