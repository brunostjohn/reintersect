import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { builder } from "#builder";
import { type TeamHeadSource, teamHead, teamMemberReadState } from "#helpers/index";
import { createChatConversation, insertStreamEntry } from "#mutations/circleChat/surface";
import { advanceReadState } from "#mutations/circleState";
import { advanceReplyActivity, insertReplyEventRows } from "#mutations/comment.utils";
import { lockPostRow } from "#mutations/locking";
import { movedContentForCircle } from "./moveQuotes.ts";

const MOVED_ID_SUFFIX_LENGTH = 4;

export const movedCommentId = (postId: string, index: number) =>
  `${postId.slice(0, 20)}${index.toString(36).padStart(MOVED_ID_SUFFIX_LENGTH, "0")}`;

export interface MovedMessageSource {
  readonly id: string;
  readonly content: ReadonlyJSONValue;
  readonly fromMemberId: string;
  readonly replyToMessageId: string | null;
  readonly createdAt: number;
  readonly mentionedOutsideMemberIds: ReadonlyArray<string>;
}

export interface MovedComment {
  readonly commentId: string;
  readonly sourceMessageId: string;
  readonly authorId: string;
  readonly content: ReadonlyJSONValue;
  readonly mentionedOutsideMemberIds: ReadonlyArray<string>;
}

interface MovedCircle extends TeamHeadSource {
  readonly id: string;
}

export interface WriteMovedConversationOptions {
  readonly team: MovedCircle;
  readonly postId: string;
  readonly title: string;
  readonly requesterMemberId: string;
  readonly moverMemberIds: readonly [string, string];
  readonly messages: Array.NonEmptyReadonlyArray<MovedMessageSource>;
  readonly movedAt: number;
}

interface KeepMoversCaughtUpOptions {
  readonly team: MovedCircle;
  readonly moverMemberIds: readonly [string, string];
}

const keepMoversCaughtUp = Effect.fn("dmExtras.keepMoversCaughtUp")(function* ({
  team,
  moverMemberIds,
}: KeepMoversCaughtUpOptions) {
  const tx = yield* TransactionService;

  const moved = yield* tx.run(builder.team.where("id", "=", team.id).related("head").one());
  const memberships = yield* tx.run(
    builder.teamMember
      .where("teamId", "=", team.id)
      .where("memberId", "IN", [...moverMemberIds])
      .related("readState"),
  );
  const readBefore = Option.fromNullable(teamHead(team).latestStreamEntryId);
  const caughtUp = Array.filter(memberships, (membership) =>
    Option.match(readBefore, {
      onNone: () => true,
      onSome: (before) => (teamMemberReadState(membership).chatReadEntryId ?? "") >= before,
    }),
  );

  yield* Effect.transposeMapOption(
    Option.flatMapNullable(Option.fromNullable(moved), (row) => teamHead(row).latestStreamEntryId),
    (chatReadEntryId) =>
      Effect.forEach(
        caughtUp,
        ({ id }) => advanceReadState({ teamMemberId: id, chatReadEntryId }),
        { discard: true },
      ),
  );
});

export const writeMovedConversation = Effect.fn("dmExtras.writeMovedConversation")(function* ({
  team,
  postId,
  title,
  requesterMemberId,
  moverMemberIds,
  messages,
  movedAt,
}: WriteMovedConversationOptions) {
  const tx = yield* TransactionService;

  if (tx.location !== "server") return [];

  yield* createChatConversation({
    engaged: true,
    postId,
    teamId: team.id,
    titleText: title,
    titleSource: "person",
    authorId: requesterMemberId,
    createdAt: movedAt,
    participantMemberIds: Array.dedupe(Array.map(messages, ({ fromMemberId }) => fromMemberId)),
  });
  yield* lockPostRow(postId);

  const commentIds = HashMap.fromIterable(
    Array.map(messages, ({ id }, index) => [id, movedCommentId(postId, index)] as const),
  );

  const moved = yield* Effect.forEach(messages, (message, index) =>
    Effect.gen(function* () {
      const commentId = movedCommentId(postId, index);
      const content = yield* movedContentForCircle({ content: message.content, teamId: team.id });
      const createdAt = movedAt + index;
      const eventId = deterministicUlid(createdAt, `${postId}:${index}`);
      const replyToMessageId = pipe(
        Option.fromNullable(message.replyToMessageId),
        Option.flatMap((parentId) => HashMap.get(commentIds, parentId)),
        Option.getOrUndefined,
      );
      const placement = yield* insertReplyEventRows({
        id: commentId,
        postId,
        teamId: team.id,
        content,
        ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
        createdAt,
        eventId,
        authorId: message.fromMemberId,
        triggeredByMemberId: null,
        streamEntry: "byCaller",
      });

      yield* tx.mutate.teamMessageBoardPostComment.update({
        id: commentId,
        saidAt: message.createdAt,
      });
      yield* advanceReplyActivity({
        postId,
        teamId: team.id,
        eventId,
        mintedParent: placement.mintedParent,
      });
      yield* insertStreamEntry({
        id: eventId,
        teamId: team.id,
        kind: "message",
        messageId: commentId,
        createdAt,
      });

      return {
        commentId,
        sourceMessageId: message.id,
        authorId: message.fromMemberId,
        content,
        mentionedOutsideMemberIds: message.mentionedOutsideMemberIds,
      } satisfies MovedComment;
    }),
  );

  yield* keepMoversCaughtUp({ team, moverMemberIds });

  return moved;
});
