import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { ApplyConnection, MirrorFollowUp, TargetCircle } from "#connect/reintersect/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService } from "@reintersect/database";
import { isConnectChatProvider } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Match, Option } from "effect";
import { scheduleMirrorFileJobs } from "#connect/copies/attach";
import { mirrorMentionRecipients } from "#connect/reintersect/mentions";
import { MEMORY_POST_EXTRACTION_JOB_OPTIONS, memoryPostDeduplication } from "#exports/memorySync";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { CreatePostDeleteKey } from "#notifications/utils";

const NOTIFICATION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export interface RunFollowUpOptions {
  readonly followUp: MirrorFollowUp;
  readonly delivery: ConnectDelivery;
  readonly connection: ApplyConnection;
  readonly sourcePeer: TeamConnectionPeer;
  readonly targetPeer: TeamConnectionPeer;
}

const circleSubject = Effect.fn("connect.circleSubject")(function* (
  { teamId, orgId }: TargetCircle,
  createdByMemberId: string | null,
) {
  const db = yield* PrismaService;

  const creator = yield* Effect.transposeMapOption(Option.fromNullable(createdByMemberId), (id) =>
    db.member.findFirst({
      where: { id, organizationId: orgId },
      select: { id: true, userId: true },
    }),
  );
  const firstMember = yield* db.teamMember.findFirst({
    where: { teamId, disabled: false },
    orderBy: { createdAt: "asc" },
    select: { member: { select: { id: true, userId: true } } },
  });

  return Option.orElse(Option.flatMap(creator, Option.fromNullable), () =>
    Option.map(Option.fromNullable(firstMember), ({ member }) => member),
  );
});

const captureMirrored = Effect.fn("connect.captureMirrored")(function* ({
  connection,
  sourcePeer,
  targetPeer,
}: Pick<RunFollowUpOptions, "connection" | "sourcePeer" | "targetPeer">) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const creator = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.createdByMemberId),
    (id) =>
      db.member.findUnique({
        where: { id },
        select: { id: true, userId: true, organizationId: true },
      }),
  );

  yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_conversation_mirrored", {
        target_connection_id: connection.id,
        direction:
          isConnectChatProvider(sourcePeer.kind) || targetPeer.id === connection.hostPeerId
            ? "inbound"
            : "outbound",
        peer_kind: sourcePeer.kind,
      }),
  );
});

export const runFollowUp = Effect.fn("connect.runFollowUp")(function* ({
  followUp,
  delivery,
  connection,
  sourcePeer,
  targetPeer,
}: RunFollowUpOptions) {
  const schedule = yield* BackgroundJobs;
  const db = yield* PrismaService;

  const idempotencyKey = `connect-${delivery.id}`;
  const deliveryId = delivery.id.toString();
  const tolerate = <A, R>(effect: Effect.Effect<A, AddJobError | GetQueueError, R>) =>
    effect.pipe(
      Effect.asVoid,
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logWarning("Failed to schedule a connect mirror job", { cause, deliveryId }),
        GetQueueError: (cause) =>
          Effect.logWarning("Failed to schedule a connect mirror job", { cause, deliveryId }),
      }),
    );
  const syncPost = (postId: string) =>
    tolerate(
      schedule("sync-post-to-meilisearch", {
        payload: { postId },
        ...SEARCH_SYNC_JOB_OPTIONS,
        deduplication: searchSyncDeduplication(`post:${postId}`),
      }),
    );
  const syncComment = (commentId: string) =>
    tolerate(
      schedule("sync-comment-to-meilisearch", {
        payload: { commentId },
        ...SEARCH_SYNC_JOB_OPTIONS,
        deduplication: searchSyncDeduplication(`comment:${commentId}`),
      }),
    );
  const extractMemories = (postId: string) =>
    tolerate(
      schedule("extract-post-memories", {
        payload: { postId },
        ...MEMORY_POST_EXTRACTION_JOB_OPTIONS,
        deduplication: memoryPostDeduplication(postId),
      }),
    );

  yield* Match.value(followUp).pipe(
    Match.tagsExhaustive({
      PostCreated: (created) =>
        Effect.gen(function* () {
          yield* syncPost(created.postId);
          yield* extractMemories(created.postId);

          if (created.backfill) return;

          const subject = yield* circleSubject(created, connection.createdByMemberId);
          const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: created.postId },
            select: { title: true, content: true },
          });
          const mentionedMemberIds = yield* mirrorMentionRecipients(created.teamId, [
            post.title,
            post.content,
          ]);

          yield* Effect.transposeMapOption(subject, ({ userId }) =>
            tolerate(
              schedule("create-ai-summary-and-notify", {
                payload: {
                  teamId: created.teamId,
                  postId: created.postId,
                  userId,
                  orgId: created.orgId,
                  mentionedMemberIds,
                },
                idempotencyKey,
                ...NOTIFICATION_JOB_OPTIONS,
              }),
            ),
          );
          yield* captureMirrored({ connection, sourcePeer, targetPeer });
        }),
      ReplyCreated: (created) =>
        Effect.gen(function* () {
          yield* syncComment(created.commentId);
          yield* extractMemories(created.postId);

          if (created.backfill) return;

          const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: created.commentId },
            select: { content: true, post: { select: { teamId: true } } },
          });
          const mentionedMemberIds = yield* mirrorMentionRecipients(reply.post.teamId, [
            reply.content,
          ]);

          yield* tolerate(
            schedule("create-comment-notifications", {
              payload: {
                actorId: created.actorId,
                commentId: created.commentId,
                mentionedMemberIds,
                repliesToId: created.repliesToId ?? undefined,
              },
              idempotencyKey,
              ...NOTIFICATION_JOB_OPTIONS,
            }),
          );
        }),
      PostEdited: ({ postId }) => syncPost(postId),
      ReplyEdited: ({ commentId }) => syncComment(commentId),
      PostRetracted: ({ postId, callMirrorIds }) =>
        Effect.gen(function* () {
          yield* tolerate(
            schedule("remove-notifications", {
              payload: { deleteKey: CreatePostDeleteKey(postId) },
              idempotencyKey,
            }),
          );
          yield* syncPost(postId);
          yield* Effect.forEach(
            callMirrorIds,
            (mirrorId) =>
              tolerate(
                schedule("sync-call-mirror-to-meilisearch", {
                  payload: { mirrorId },
                  ...SEARCH_SYNC_JOB_OPTIONS,
                  deduplication: searchSyncDeduplication(`call-mirror:${mirrorId}`),
                }),
              ),
            { discard: true },
          );
        }),
      ReplyRetracted: ({ commentIds }) =>
        tolerate(
          schedule("remove-comment-subtree-artifacts", {
            payload: { commentIds },
            idempotencyKey,
          }),
        ),
    }),
  );
  yield* scheduleMirrorFileJobs(followUp);
});
