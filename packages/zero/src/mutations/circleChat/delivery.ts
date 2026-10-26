import type { JSONContent } from "@tiptap/core";
import type { lockWritableCircle } from "#mutations/circleChat/access";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Match, Option } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException } from "#effect/errors";
import {
  isActiveTeamMemberBySession,
  type SessionCtx,
  teamHead,
  teamMemberReadState,
} from "#helpers/index";
import { replyActivityFromChat } from "#mutations/activityChat";
import { promoteLockedAppConversation } from "#mutations/appConversation";
import { lockCirclePost } from "#mutations/circleChat/access";
import { insertStreamEntry } from "#mutations/circleChat/surface";
import { advanceReadState } from "#mutations/circleState";
import {
  advanceReplyActivity,
  ensurePostFollow,
  insertReplyEventRows,
  placeReplyEventRows,
} from "#mutations/comment.utils";
import { rejectUnfiledPolls, syncDocumentPolls } from "#mutations/documentPolls";
import { lockTeamMemberRow } from "#mutations/locking";
import { rejectStagedMessage } from "#mutations/stagedMessages";
import { ensurePostCounts } from "#mutations/turnState";

type WritableCircle = Effect.Effect.Success<ReturnType<typeof lockWritableCircle>>;

type CirclePost = Effect.Effect.Success<ReturnType<typeof lockCirclePost>>;

interface SessionTeamMemberOptions {
  readonly teamId: string;
  readonly ctx: SessionCtx;
}

export const findSessionTeamMember = Effect.fn("circleChat.findSessionTeamMember.client")(
  function* ({ teamId, ctx }: SessionTeamMemberOptions) {
    const tx = yield* TransactionService;

    return yield* tx
      .run(
        isActiveTeamMemberBySession(ctx)(builder.teamMember)
          .where("teamId", "=", teamId)
          .related("readState")
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
  },
);

export const lockSessionTeamMember = Effect.fn("circleChat.lockSessionTeamMember.client")(
  function* (options: SessionTeamMemberOptions) {
    const candidate = yield* findSessionTeamMember(options);

    yield* lockTeamMemberRow(candidate.id);

    return yield* findSessionTeamMember(options);
  },
);

interface KeepSenderCaughtUpOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly previousHead: string | null;
  readonly entryId: string;
}

const keepSenderCaughtUp = Effect.fn("circleChat.keepSenderCaughtUp.client")(function* ({
  ctx,
  teamId,
  previousHead,
  entryId,
}: KeepSenderCaughtUpOptions) {
  const teamMember = yield* lockSessionTeamMember({ teamId, ctx });
  const readThrough = teamMemberReadState(teamMember).chatReadEntryId;
  if (readThrough === null || (previousHead !== null && readThrough < previousHead)) return;

  yield* advanceReadState({ teamMemberId: teamMember.id, chatReadEntryId: entryId });
});

interface ChatSendTargetOptions {
  readonly teamId: string;
  readonly postId: string | null | undefined;
  readonly replyToMessageId: string | null | undefined;
}

export const lockChatSendTarget = Effect.fn("circleChat.lockChatSendTarget.client")(function* ({
  teamId,
  postId,
  replyToMessageId,
}: ChatSendTargetOptions) {
  const tx = yield* TransactionService;

  const post = yield* Effect.transposeMapOption(Option.fromNullable(postId), (filedPostId) =>
    lockCirclePost(teamId, filedPostId),
  );

  if (Option.exists(post, ({ mergedIntoPostId }) => mergedIntoPostId !== null)) {
    return yield* new InvalidArgumentException({
      message: "That conversation was merged into another one",
      argumentName: "postId",
    });
  }

  const target = yield* Effect.transposeMapOption(
    Option.fromNullable(replyToMessageId),
    (targetId) =>
      tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", targetId)
            .where("teamId", "=", teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable)),
  );

  yield* Effect.transposeMapOption(target, rejectStagedMessage);

  return post;
});

const ulidMs = (id: string | null | undefined) =>
  Option.match(Option.fromNullable(id), { onNone: () => 0, onSome: decodeUlidTime });

interface ChatSendFloorOptions {
  readonly team: Parameters<typeof teamHead>[0];
  readonly postId: string | null | undefined;
}

export const chatSendFloorMs = Effect.fn("circleChat.chatSendFloorMs.client")(function* ({
  team,
  postId,
}: ChatSendFloorOptions) {
  const tx = yield* TransactionService;

  const head = teamHead(team);
  const tail = yield* Effect.transposeMapOption(Option.fromNullable(postId), (filedPostId) =>
    tx.run(
      builder.teamMessageBoardPostEvent
        .where("rootPostId", "=", filedPostId)
        .orderBy("id", "desc")
        .one(),
    ),
  );

  return Math.max(
    ulidMs(head.latestStreamEntryId),
    ulidMs(head.latestActivityId),
    ulidMs(Option.getOrNull(Option.flatMapNullable(tail, (event) => event?.id))),
  );
});

type ChatMessageRowWrite = "insert" | "publish";

interface ChatMessageRowOptions {
  readonly id: string;
  readonly content: JSONContent;
  readonly createdAt: number;
}

const publishStagedRow = Effect.fn("circleChat.publishStagedRow.client")(function* ({
  id,
  content,
  createdAt,
}: ChatMessageRowOptions) {
  const tx = yield* TransactionService;

  yield* tx.mutate.teamMessageBoardPostComment.update({
    id,
    content,
    createdAt,
    updatedAt: createdAt,
    uploadStaged: false,
    publishedAt: createdAt,
    stagedUploads: null,
  });
});

interface PlaceChatMessageOptions {
  readonly ctx: SessionCtx;
  readonly team: WritableCircle;
  readonly post: Option.Option<CirclePost>;
  readonly id: string;
  readonly content: JSONContent;
  readonly replyToMessageId: string | undefined;
  readonly postSubscriberId: string | undefined;
  readonly eventId: string;
  readonly createdAt: number;
  readonly previousHead: string | null;
  readonly write: ChatMessageRowWrite;
}

export const placeChatMessage = Effect.fn("circleChat.placeChatMessage.client")(function* ({
  ctx,
  team,
  post,
  id,
  content,
  replyToMessageId,
  postSubscriberId,
  eventId,
  createdAt,
  previousHead,
  write,
}: PlaceChatMessageOptions) {
  const tx = yield* TransactionService;

  yield* Option.match(post, {
    onNone: () =>
      rejectUnfiledPolls(content).pipe(
        Effect.andThen(() =>
          Match.value(write).pipe(
            Match.when("insert", () =>
              tx.mutate.teamMessageBoardPostComment.insert({
                id,
                content,
                postId: null,
                teamId: team.id,
                replyToMessageId: replyToMessageId ?? null,
                filing: "pending",
                createdAt,
                updatedAt: createdAt,
                authorId: ctx.memberId,
                triggeredByMemberId: null,
                internal: false,
                uploadStaged: false,
              }),
            ),
            Match.when("publish", () => publishStagedRow({ id, content, createdAt })),
            Match.exhaustive,
          ),
        ),
      ),
    onSome: Effect.fn("circleChat.placeChatMessage.filed.client")(function* (filedPost) {
      const rows = {
        id,
        postId: filedPost.id,
        teamId: team.id,
        createdAt,
        eventId,
        authorId: ctx.memberId,
        streamEntry: "byCaller" as const,
      };
      const placement = yield* Match.value(write).pipe(
        Match.when("insert", () =>
          insertReplyEventRows({ ...rows, content, replyToMessageId, triggeredByMemberId: null }),
        ),
        Match.when("publish", () =>
          ensurePostCounts(filedPost.id).pipe(
            Effect.andThen(() => publishStagedRow({ id, content, createdAt })),
            Effect.andThen(() => placeReplyEventRows(rows)),
          ),
        ),
        Match.exhaustive,
      );
      const publishedContent = yield* syncDocumentPolls({
        content,
        postId: filedPost.id,
        commentId: id,
        memberId: ctx.memberId,
      });

      yield* tx.mutate.teamMessageBoardPostComment
        .update({ id, content: publishedContent })
        .pipe(Effect.when(() => publishedContent !== content));
      yield* promoteLockedAppConversation({
        post: filedPost,
        team,
        eventId,
        createdAt,
        promotedByMemberId: ctx.memberId,
      }).pipe(Effect.when(() => filedPost.appStreamId !== null && filedPost.promotedAt === null));
      yield* advanceReplyActivity({
        postId: filedPost.id,
        teamId: team.id,
        eventId,
        mintedParent: placement.mintedParent,
      });

      const teamMember = yield* findSessionTeamMember({ teamId: team.id, ctx });

      yield* Effect.transposeMapOption(Option.fromNullable(postSubscriberId), (subscriberId) =>
        ensurePostFollow({ postId: filedPost.id, teamMemberId: teamMember.id, subscriberId }),
      );
    }),
  });

  const filedPostId = Option.map(post, ({ id: filedId }) => filedId);

  yield* replyActivityFromChat({
    memberId: ctx.memberId,
    teamId: team.id,
    postId: Option.getOrNull(filedPostId),
    filedPostId,
    replyToMessageId,
    eventId,
    at: yield* Clock.currentTimeMillis,
  });
  yield* insertStreamEntry({
    id: eventId,
    teamId: team.id,
    kind: "message",
    messageId: id,
    createdAt,
  });
  yield* keepSenderCaughtUp({ ctx, teamId: team.id, previousHead, entryId: eventId });
});
