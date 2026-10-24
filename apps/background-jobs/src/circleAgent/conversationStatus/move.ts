import type { PlacementResult } from "@reintersect/zero/mutations";
import type { AgentWriteMember } from "#circleAgent/writeTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option } from "effect";
import { scheduleAppMessageFiled } from "#apps/events/structureHooks";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";

const followUpsUnscheduled = (cause: unknown) =>
  Effect.logWarning("Couldn't schedule the follow-ups for a request Reintersect filed", { cause });

const moveFailed = (cause: unknown) =>
  Effect.logError("Reintersect couldn't file the request", { cause }).pipe(Effect.as(false));

interface MoveFollowUpsOptions {
  readonly circleId: string;
  readonly correctionId: string;
  readonly moved: PlacementResult;
}

const scheduleMoveFollowUps = Effect.fn("circleAgent.conversationStatus.moveFollowUps")(
  function* ({ circleId, correctionId, moved }: MoveFollowUpsOptions) {
    const structuring = yield* StructuringScheduling;

    const nowMs = yield* Clock.currentTimeMillis;
    const conversations = Array.dedupe([
      ...moved.fromPostIds,
      ...Option.toArray(Option.fromNullable(moved.toPostId)),
    ]);

    yield* Effect.all(
      [
        structuring.advanceCards({
          teamId: circleId,
          postIds: conversations,
          activity: { id: createUlid(nowMs), occurredAt: nowMs },
          restartKey: Option.none(),
        }),
        structuring.syncMessages(moved.movedIds),
        structuring.syncPosts(conversations),
        structuring.bindConversations(conversations),
        structuring.extractConversations(conversations),
        scheduleAppMessageFiled({
          key: correctionId,
          payload: { teamId: circleId, filing: "corrected", changes: moved.refiled },
        }),
      ],
      { discard: true },
    );
  },
  Effect.catchTags({
    AddJobError: followUpsUnscheduled,
    GetQueueError: followUpsUnscheduled,
    RedisError: followUpsUnscheduled,
    PrismaConnectionError: followUpsUnscheduled,
  }),
);

interface MovedReadOptions {
  readonly correctionId: string;
  readonly messageId: string;
  readonly toPostId: string;
}

const readMoved = Effect.fn("circleAgent.conversationStatus.readMoved")(function* ({
  correctionId,
  messageId,
  toPostId,
}: MovedReadOptions) {
  const db = yield* PrismaService;

  const [correction, applied] = yield* Effect.all(
    [
      db.conversationCorrection.findUnique({
        where: { id: correctionId },
        select: { fromPostId: true },
      }),
      db.messagePlacementLog.findMany({
        where: { requestKey: correctionId, outcome: "applied" },
        select: { messageId: true },
      }),
    ],
    { concurrency: "unbounded" },
  );

  return Option.map(Option.fromNullable(correction), ({ fromPostId }): PlacementResult => {
    const movedIds = Array.isNonEmptyReadonlyArray(applied)
      ? Array.map(applied, (row) => row.messageId)
      : [messageId];

    return {
      movedIds,
      fromPostIds: Array.fromNullable(fromPostId),
      toPostId,
      skipped: [],
      refiled: Array.filterMap(movedIds, (id) =>
        Option.liftPredicate(
          { messageId: id, fromPostId, toPostId },
          () => fromPostId !== toPostId,
        ),
      ),
    };
  });
});

interface MoveRequestOptions {
  readonly messageId: string;
  readonly toPostId: string;
  readonly circleId: string;
  readonly member: AgentWriteMember;
}

export const moveRequest = Effect.fn("circleAgent.conversationStatus.moveRequest")(function* ({
  messageId,
  toPostId,
  circleId,
  member,
}: MoveRequestOptions) {
  const zero = yield* ServerZero;
  const analytics = yield* AnalyticsService;

  const correctionId = createId();
  const moved = yield* zero
    .runMutator(circleChatClientMutators.moveMessages, {
      args: { teamId: circleId, messageIds: [messageId], toPostId, correctionId },
      ctx: member,
    })
    .pipe(
      Effect.as(true),
      Effect.catchTags({
        InvalidArgumentException: ({ message }) =>
          Effect.logWarning("Reintersect couldn't file the request", { message }).pipe(
            Effect.as(false),
          ),
        NoSuchElementException: () => Effect.succeed(false),
        ConnectCircleReadOnlyError: () => Effect.succeed(false),
        ZeroError: moveFailed,
      }),
    );

  if (!moved) return false;

  const placed = yield* readMoved({ correctionId, messageId, toPostId }).pipe(
    Effect.catchTag("PrismaConnectionError", (cause) =>
      Effect.logWarning("Couldn't read back the request Reintersect filed", { cause }).pipe(
        Effect.as(Option.none<PlacementResult>()),
      ),
    ),
  );

  yield* Effect.transposeMapOption(placed, (result) =>
    Effect.all(
      [
        analytics.forSubject({ circleId, ...member }).capture("circle_chat_correction_made", {
          correction_id: correctionId,
          kind: "move",
          message_count: result.movedIds.length,
          origin: "circle_agent",
          $insert_id: `circle-chat-correction-made-${correctionId}`,
        }),
        scheduleMoveFollowUps({ circleId, correctionId, moved: result }),
      ],
      { discard: true },
    ),
  );

  return true;
});
