import type { ConversationType, Prisma } from "@reintersect/database";
import type { Cause } from "effect";
import type { InitiationModel } from "#memory/initiations/model";
import { createId } from "@paralleldrive/cuid2";
import {
  AGENT_INITIATION_SYSTEM_EVENT_KIND,
  AGENT_MEMORY_CURRENT_WHERE,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { Notifications } from "#exports/services/notifications";
import { memoryExtrasOn } from "#memory/extrasFlag";
import {
  INITIATION_NOTIFICATION_BODIES,
  INITIATION_TITLES,
  type InitiationFact,
  initiationBody,
} from "#memory/initiations/copy";
import {
  AGENT_INITIATIONS_WEEKENDS_ENABLED,
  isWeekend,
  memberDay,
  memberDayStart,
} from "#memory/initiations/limits";
import { initiationModel } from "#memory/initiations/model";
import { InitiationScheduling } from "#memory/initiations/scheduling";

const OPEN_AGENT_INITIATION_JOB = "open-agent-initiated-conversation";

export const AGENT_INITIATION_NOTIFICATION_DELAY_MS = 120_000;

const MEMORIES_GONE_SKIP_REASON = "memories_gone";

const UNNAMED_MEMBER = "them";

const INITIATION_SELECT = {
  id: true,
  memberId: true,
  memoryIds: true,
  organizationId: true,
  status: true,
  trigger: true,
  member: {
    select: {
      agentInitiationsEnabled: true,
      deactivated: true,
      timeZone: true,
      userId: true,
      user: { select: { firstName: true } },
    },
  },
} satisfies Prisma.MemberAgentInitiationSelect;

type PendingInitiation = Prisma.MemberAgentInitiationGetPayload<{
  select: typeof INITIATION_SELECT;
}>;

type InitiationSkipReason =
  | "weekend"
  | "had_conversation"
  | "inactive"
  | "flag_off"
  | "no_model"
  | "disabled_by_member";

interface SkipInitiationOptions {
  readonly initiation: PendingInitiation;
  readonly reason: InitiationSkipReason;
}

const skipInitiation = Effect.fn("memory.initiations.skip")(function* ({
  initiation,
  reason,
}: SkipInitiationOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const skipped = yield* db.memberAgentInitiation.updateMany({
    where: { id: initiation.id, status: "pending" },
    data: { status: "skipped", skipReason: reason },
  });

  yield* analytics
    .forSubject({
      memberId: initiation.memberId,
      orgId: initiation.organizationId,
      userId: initiation.member.userId,
    })
    .capture("agent_initiation_skipped", {
      trigger: initiation.trigger,
      reason,
      $insert_id: `agent-initiation-skipped-${initiation.id}`,
    })
    .pipe(Effect.when(() => skipped.count === 1));
});

const initiationFacts = Effect.fn("memory.initiations.facts")(function* (
  initiation: PendingInitiation,
) {
  const db = yield* PrismaService;

  const memories = yield* db.agentMemory.findMany({
    select: { createdAt: true, id: true, text: true, validUntil: true },
    where: { id: { in: initiation.memoryIds }, ...AGENT_MEMORY_CURRENT_WHERE },
  });
  const { timeZone } = initiation.member;

  return pipe(
    initiation.memoryIds,
    Array.filterMap((id) => Array.findFirst(memories, (memory) => memory.id === id)),
    Array.map(
      ({ createdAt, text, validUntil }): InitiationFact => ({
        date: memberDay({
          now: initiation.trigger === "core_fact_expiring" ? (validUntil ?? createdAt) : createdAt,
          timeZone,
        }),
        text,
      }),
    ),
  );
});

interface CreateInitiatedConversationOptions {
  readonly body: string;
  readonly conversationId: string;
  readonly initiation: PendingInitiation;
  readonly model: InitiationModel;
  readonly now: Date;
}

const createInitiatedConversation = Effect.fn("memory.initiations.createConversation")(function* ({
  body,
  conversationId,
  initiation,
  model,
  now,
}: CreateInitiatedConversationOptions) {
  const db = yield* PrismaService;

  const systemEventId = createId();
  const eventId = createUlid(now.getTime());

  return yield* db.$transaction(
    Effect.gen(function* () {
      const conversation = yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: initiation.memberId,
          organizationId: initiation.organizationId,
          purpose: "chat",
          title: INITIATION_TITLES[initiation.trigger],
          modelProvider: model.modelProvider,
          modelId: model.modelId,
          reasoningEffort: model.reasoningEffort,
          state: {
            create: {
              generationRequestedAt: now,
              generationRequestedById: initiation.memberId,
              eventCount: 1,
              messageCount: 0,
            },
          },
          lastMessageAt: now,
          participants: { create: { memberId: initiation.memberId, lastParticipatedAt: now } },
          systemEvents: {
            create: {
              id: systemEventId,
              kind: AGENT_INITIATION_SYSTEM_EVENT_KIND,
              data: { summary: body },
            },
          },
        },
        select: { conversationType: true },
      });

      yield* db.memberAgentConversationEvent.create({
        data: { id: eventId, conversationId, sortPath: eventId, systemEventId },
      });

      return conversation;
    }),
  );
});

interface FailInitiationOptions {
  readonly cause: Cause.Cause<unknown>;
  readonly conversationId: string;
  readonly initiationId: string;
}

const failInitiation = Effect.fn("memory.initiations.fail")(function* ({
  cause,
  conversationId,
  initiationId,
}: FailInitiationOptions) {
  const db = yield* PrismaService;

  yield* Effect.logError("Failed to open an agent initiated conversation", {
    cause,
    conversationId,
    initiationId,
  });
  yield* db.memberAgentConversation
    .deleteMany({ where: { id: conversationId } })
    .pipe(Effect.ignore);
  yield* db.memberAgentInitiation
    .updateMany({ where: { id: initiationId, status: "pending" }, data: { status: "failed" } })
    .pipe(Effect.ignore);
});

interface OpenInitiatedTurnOptions {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly initiation: PendingInitiation;
  readonly model: InitiationModel;
}

const openInitiatedTurn = Effect.fn("memory.initiations.openTurn")(function* ({
  conversationId,
  conversationType,
  initiation,
  model,
}: OpenInitiatedTurnOptions) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;
  const initiationScheduling = yield* InitiationScheduling;

  const streamId = createId();
  const unlockId = createId();
  const mutex = redis.synchronizedMutex(conversationId);

  yield* mutex.unsafeLock;
  yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));
  yield* initiationScheduling
    .scheduleInitiatedTurn({
      chatId: conversationId,
      conversationType,
      initiationId: initiation.id,
      memberId: initiation.memberId,
      modelId: model.modelId,
      modelProvider: model.modelProvider,
      reasoningEffort: model.reasoningEffort,
      streamId,
      unlockId,
    })
    .pipe(
      Effect.onError(() =>
        redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
      ),
    );
  yield* db.memberAgentInitiation.updateMany({
    where: { id: initiation.id, status: "pending" },
    data: { status: "opened", conversationId },
  });
});

export const openInitiatedConversation = Effect.fn("memory.initiations.open")(function* (
  initiationId: string,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const notify = yield* Notifications;

  const found = yield* db.memberAgentInitiation
    .findUnique({ where: { id: initiationId }, select: INITIATION_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found) || found.value.status !== "pending") return;

  const initiation = found.value;
  const { organizationId } = initiation;
  const { timeZone, userId } = initiation.member;
  const extrasOn = yield* memoryExtrasOn({
    job: OPEN_AGENT_INITIATION_JOB,
    organizationId,
    userId,
  });

  if (!extrasOn) return yield* skipInitiation({ initiation, reason: "flag_off" });

  if (initiation.member.deactivated)
    return yield* skipInitiation({ initiation, reason: "inactive" });

  if (!initiation.member.agentInitiationsEnabled)
    return yield* skipInitiation({ initiation, reason: "disabled_by_member" });

  const now = new Date(yield* Clock.currentTimeMillis);
  const weekendsEnabled = yield* AGENT_INITIATIONS_WEEKENDS_ENABLED;

  if (!weekendsEnabled && isWeekend(memberDay({ now, timeZone }))) {
    return yield* skipInitiation({ initiation, reason: "weekend" });
  }

  const participation = yield* db.memberAgentConversationParticipant
    .findFirst({
      select: { id: true },
      where: {
        memberId: initiation.memberId,
        sharedAt: null,
        lastParticipatedAt: { gte: memberDayStart({ now, timeZone }) },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(participation)) {
    return yield* skipInitiation({ initiation, reason: "had_conversation" });
  }

  const model = yield* initiationModel({
    memberId: initiation.memberId,
    organizationId,
    userId,
  });

  if (Option.isNone(model)) return yield* skipInitiation({ initiation, reason: "no_model" });

  const facts = yield* initiationFacts(initiation);
  const body = initiationBody({
    facts,
    firstName: initiation.member.user.firstName ?? UNNAMED_MEMBER,
    trigger: initiation.trigger,
  });

  if (Option.isNone(body)) {
    yield* Effect.logInfo("Skipped an agent initiation whose memories are gone", { initiationId });
    yield* db.memberAgentInitiation.updateMany({
      where: { id: initiationId, status: "pending" },
      data: { status: "skipped", skipReason: MEMORIES_GONE_SKIP_REASON },
    });

    return;
  }

  const conversationId = createId();

  const { conversationType } = yield* createInitiatedConversation({
    body: body.value,
    conversationId,
    initiation,
    model: model.value,
    now,
  });
  yield* openInitiatedTurn({
    conversationId,
    conversationType,
    initiation,
    model: model.value,
  }).pipe(Effect.onError((cause) => failInitiation({ cause, conversationId, initiationId })));
  yield* notify("agent-conversation-initiated", {
    payload: { conversationId, body: INITIATION_NOTIFICATION_BODIES[initiation.trigger] },
    idempotencyKey: conversationId,
    delay: AGENT_INITIATION_NOTIFICATION_DELAY_MS,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to queue the agent initiation notification", {
        cause,
        conversationId,
      }),
    ),
  );
  yield* analytics
    .forSubject({ memberId: initiation.memberId, orgId: organizationId, userId })
    .capture("agent_conversation_initiated", {
      conversation_id: conversationId,
      initiation_id: initiation.id,
      trigger: initiation.trigger,
      memory_count: facts.length,
      model_provider: model.value.modelProvider,
      model_id: model.value.modelId,
      $insert_id: `agent-initiation-${initiation.id}`,
    });
});
