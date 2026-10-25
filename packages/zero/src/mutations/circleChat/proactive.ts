import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import type { ProactiveCase } from "@reintersect/effect/schema";
import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { builder } from "#builder";
import { teamHead } from "#helpers/index";
import { lockCirclePost, lockSystemCircle } from "#mutations/circleChat/access";
import { insertStreamEntry } from "#mutations/circleChat/surface";
import { advanceReplyActivity, insertReplyEventRows } from "#mutations/comment.utils";

interface InsertProactiveNoteOptions {
  readonly teamId: string;
  readonly proactiveId: string;
  readonly messageId: string;
  readonly entryId: string;
  readonly createdAt: number;
  readonly content: ReadonlyJSONValue;
  readonly kind: ProactiveCase;
  readonly postId: string | null;
  readonly relatedPostId?: string | null;
  readonly decisionId?: string | null;
  readonly citations: ReadonlyArray<string>;
  readonly anchorMessageId?: string;
  readonly replyToMessageId?: string;
  readonly turnId?: string;
  readonly mentionedMemberIds: ReadonlyArray<string>;
}

export const insertProactiveNote = Effect.fn("circleChat.insertProactiveNote.client")(function* ({
  teamId,
  proactiveId,
  messageId,
  entryId,
  createdAt,
  content,
  kind,
  postId,
  relatedPostId,
  decisionId,
  citations,
  anchorMessageId,
  replyToMessageId,
  turnId,
  mentionedMemberIds,
}: InsertProactiveNoteOptions) {
  const tx = yield* TransactionService;

  const team = yield* lockSystemCircle(teamId);
  const post = yield* Effect.transposeMapOption(Option.fromNullable(postId), (id) =>
    lockCirclePost(teamId, id),
  );
  const stampedEntryId = clampSortPath({
    candidate: entryId,
    lastSortPath: teamHead(team).latestStreamEntryId ?? null,
    nowMs: createdAt,
  });

  yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (targetId) =>
    tx
      .run(
        builder.teamMessageBoardPostComment
          .where("id", "=", targetId)
          .where("teamId", "=", teamId)
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable)),
  );

  yield* Option.match(post, {
    onNone: () =>
      tx.mutate.teamMessageBoardPostComment.insert({
        id: messageId,
        content,
        postId: null,
        teamId,
        replyToMessageId: replyToMessageId ?? null,
        filing: "machine",
        createdAt,
        updatedAt: createdAt,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        triggeredByMemberId: null,
        internal: false,
        uploadStaged: false,
      }),
    onSome: (filedPost) =>
      insertReplyEventRows({
        id: messageId,
        postId: filedPost.id,
        teamId,
        content,
        replyToMessageId,
        createdAt,
        eventId: stampedEntryId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        triggeredByMemberId: null,
        streamEntry: "byCaller",
      }).pipe(
        Effect.andThen((placement) =>
          advanceReplyActivity({
            postId: filedPost.id,
            teamId,
            eventId: stampedEntryId,
            mintedParent: placement.mintedParent,
          }),
        ),
      ),
  });
  yield* insertStreamEntry({
    id: stampedEntryId,
    teamId,
    kind: "message",
    messageId,
    createdAt,
  });

  const cards = yield* tx.run(
    builder.conversationCard
      .where("teamId", "=", teamId)
      .where("id", "IN", Option.toArray(Option.fromNullable(postId))),
  );
  const related = yield* Effect.transposeMapOption(Option.fromNullable(relatedPostId), (id) =>
    tx.run(
      builder.conversationCard
        .where("id", "=", id)
        .whereExists("team", (circle) => circle.where("orgId", "=", team.orgId))
        .one(),
    ),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));
  const decisions = yield* tx.run(
    builder.teamMessageBoardPostDecision.where(
      "id",
      "IN",
      Option.toArray(Option.fromNullable(decisionId)),
    ),
  );
  const cardIds = HashSet.fromIterable(Array.map(cards, ({ id }) => id));

  yield* tx.mutate.proactiveMessage.insert({
    id: proactiveId,
    teamId,
    messageId,
    anchorMessageId: anchorMessageId ?? null,
    turnId: turnId ?? null,
    kind,
    postId: Option.fromNullable(postId).pipe(
      Option.filter((id) => HashSet.has(cardIds, id)),
      Option.getOrNull,
    ),
    decisionId: Option.getOrNull(Option.map(Array.head(decisions), ({ id }) => id)),
    relatedPostId: Option.getOrNull(Option.map(related, ({ id }) => id)),
    citations: Array.fromIterable(citations),
    mentionedMemberIds: Array.dedupe(mentionedMemberIds),
    createdAt,
  });

  return { messageId, entryId: stampedEntryId };
});
