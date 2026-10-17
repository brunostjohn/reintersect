import type {
  AppendChatMessageOptions,
  AppendedReply,
  AppendReplyOptions,
} from "#circleTimeline/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { bumpLatestStreamEntryId } from "@reintersect/database/circleChat/prisma";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { Clock, Effect, Option } from "effect";
import { CircleTimelineTeamNotFoundError } from "#circleTimeline/errors";
import { mintEventId } from "#circleTimeline/eventId";
import { withTransaction } from "#circleTimeline/records";

type AppendReply<E, R> = (options: AppendReplyOptions) => Effect.Effect<AppendedReply, E, R>;

export const makeAppendChatMessage = <E, R>(db: PrismaService, appendReply: AppendReply<E, R>) =>
  Effect.fn("circleTimeline.appendChatMessage")(function* ({
    tx,
    teamId,
    authorActorId,
    content,
    createdAt: requestedAt,
    eventId: requestedEventId,
    postId,
    replyToMessageId,
  }: AppendChatMessageOptions) {
    yield* Effect.annotateCurrentSpan({ "circle.id": teamId });

    const team = yield* db.team.findUnique({ where: { id: teamId }, select: teamHeadSelect }).pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new CircleTimelineTeamNotFoundError({ teamId }),
      ),
    );
    const nowMs = yield* Clock.currentTimeMillis;
    const entry = yield* mintEventId({
      createdAt: requestedAt,
      eventId: Option.some(requestedEventId),
      floor: [teamHead(team).latestStreamEntryId],
      nowMs,
    });

    const message = yield* Option.match(Option.fromNullable(postId), {
      onSome: (filedPostId) =>
        appendReply({
          tx,
          postId: filedPostId,
          authorActorId,
          content,
          createdAt: entry.createdAt,
          eventId: entry.eventId,
          replyToMessageId,
        }),
      onNone: () =>
        db.teamMessageBoardPostComment
          .create({
            data: {
              id: createId(),
              postId: null,
              teamId,
              authorId: authorActorId,
              content,
              filing: "pending",
              replyToMessageId,
              internal: false,
              createdAt: entry.createdAt,
              updatedAt: entry.createdAt,
            },
            select: { id: true },
          })
          .pipe(Effect.map(({ id }) => ({ commentId: id, ...entry }))),
    });

    yield* db.circleStreamEntry.create({
      data: {
        id: entry.eventId,
        teamId,
        kind: "message",
        messageId: message.commentId,
        createdAt: message.createdAt,
      },
    });
    yield* bumpLatestStreamEntryId({ teamId, entryId: entry.eventId }).pipe(
      Effect.provideService(PrismaService, db),
    );

    return { commentId: message.commentId, entryId: entry.eventId, createdAt: message.createdAt };
  }, withTransaction);
