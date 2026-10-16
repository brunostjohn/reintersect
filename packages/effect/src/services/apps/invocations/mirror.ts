import { REINTERSECT_APP_INVOCATION_UPDATE_WINDOW } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option } from "effect";
import { wakeConnectDrain } from "#services/connect/wake";
import { RedisClientService } from "#services/redis";

export const APP_ANSWER_MIRROR_RESYNC_JOB = "resync-app-answer-mirror";

const pendingKey = (messageId: string) => `app-answer-mirror-pending:${messageId}`;

export const captureAppAnswerMirror = Effect.fn("appAnswers.captureMirror")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId },
    select: {
      teamId: true,
      postId: true,
      post: { select: { teamId: true } },
      streamEntry: { select: { id: true } },
    },
  });
  const chatTeamId = Option.fromNullable(message).pipe(
    Option.filter(({ streamEntry }) => streamEntry !== null),
    Option.flatMap(({ teamId }) => Option.fromNullable(teamId)),
  );
  const boardReply = Option.fromNullable(message).pipe(
    Option.filter(() => Option.isNone(chatTeamId)),
    Option.flatMap(({ postId, post }) =>
      Option.all({
        postId: Option.fromNullable(postId),
        teamId: Option.fromNullable(post?.teamId),
      }),
    ),
  );

  yield* Effect.transposeMapOption(chatTeamId, (teamId) =>
    db.$executeRaw(
      Prisma.sql`SELECT connect_enqueue_coalesced(${teamId}, 'message'::"ConnectObjectKind", ${messageId}, ${messageId}, NULL::"ConnectPeerKind")`,
    ),
  );
  yield* Effect.transposeMapOption(boardReply, ({ teamId, postId }) =>
    db.$executeRaw(
      Prisma.sql`SELECT connect_enqueue_coalesced(${teamId}, 'reply'::"ConnectObjectKind", ${messageId}, ${postId}, NULL::"ConnectPeerKind")`,
    ),
  );
});

export const markAppAnswerMirrorPending = Effect.fn("appAnswers.markMirrorPending")(function* (
  messageId: string,
) {
  const redis = yield* RedisClientService;

  return yield* redis.setIfAbsent(
    pendingKey(messageId),
    "1",
    REINTERSECT_APP_INVOCATION_UPDATE_WINDOW,
  );
});

export const settleAppAnswerMirror = Effect.fn("appAnswers.settleMirror")(function* (
  messageId: string,
) {
  const redis = yield* RedisClientService;

  const pending = yield* redis.getAndDelete(pendingKey(messageId));

  yield* captureAppAnswerMirror(messageId).pipe(Effect.when(() => pending !== null));
});

export const resyncAppAnswerMirror = Effect.fn("appAnswers.resyncMirror")(function* (
  messageId: string,
) {
  const redis = yield* RedisClientService;

  const pending = yield* redis.has(pendingKey(messageId));

  if (!pending) return;

  yield* captureAppAnswerMirror(messageId);
  yield* redis.delete(pendingKey(messageId));
  yield* Effect.forkDaemon(wakeConnectDrain);
});
