import { TransactionService } from "@reintersect/effect/clientServices";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import {
  bySlug,
  hasActiveTeamMemberBySession,
  hasTeamAccessBySession,
  inAccessiblePostBySession,
  inAccessibleTeamBySession,
  isDisconnectedPeerTeam,
  isMemberFull,
  type SessionCtx,
  type TeamAccess,
} from "#helpers/index";
import { lockConversationPair, lockPostRow, lockTeamRow } from "#mutations/locking";
import { assertPostDeletable } from "#mutations/post.utils";

interface FindLockedAccessibleTeamBySlugOptions {
  teamSlug: string;
  ctx: SessionCtx;
  access: TeamAccess;
}

interface FindLockedAccessibleTeamByIdOptions {
  teamId: string;
  ctx: SessionCtx;
  access: TeamAccess;
}

export const findLockedAccessibleTeamById = Effect.fn(
  "locking.findLockedAccessibleTeamById.client",
)(function* ({ teamId, ctx, access }: FindLockedAccessibleTeamByIdOptions) {
  const tx = yield* TransactionService;

  const teamQuery = builder.team
    .where("id", "=", teamId)
    .whereExists("teamMembers", hasTeamAccessBySession(ctx, access))
    .related("head")
    .one();
  const candidate = yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* lockTeamRow(candidate.id);

  return yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));
});

export const findLockedAccessibleTeamBySlug = Effect.fn(
  "locking.findLockedAccessibleTeamBySlug.client",
)(function* ({ teamSlug, ctx, access }: FindLockedAccessibleTeamBySlugOptions) {
  const tx = yield* TransactionService;

  const teamQuery = bySlug(
    ctx,
    teamSlug,
  )(builder.team)
    .whereExists("teamMembers", hasTeamAccessBySession(ctx, access))
    .related("head")
    .one();
  const candidate = yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* lockTeamRow(candidate.id);

  return yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));
});

export const assertCircleWritable = Effect.fn("locking.assertCircleWritable.client")(function* (
  teamId: string,
) {
  const tx = yield* TransactionService;

  const readOnlyPeer = yield* tx.run(
    isDisconnectedPeerTeam(teamId)(builder.teamConnectionPeer).one(),
  );

  if (readOnlyPeer !== undefined) {
    return yield* new ConnectCircleReadOnlyError();
  }
});

interface FindLockedAccessiblePostOptions {
  postId: string;
  ctx: SessionCtx;
}

export const findLockedAccessiblePostWithTeam = Effect.fn(
  "locking.findLockedAccessiblePostWithTeam.client",
)(function* ({ postId, ctx }: FindLockedAccessiblePostOptions) {
  const tx = yield* TransactionService;

  const postQuery = inAccessibleTeamBySession(ctx)(
    builder.teamMessageBoardPost.where("id", "=", postId),
  ).one();
  const candidate = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* lockTeamRow(candidate.teamId);
  yield* lockPostRow(candidate.id);

  const team = yield* tx
    .run(builder.team.where("id", "=", candidate.teamId).related("head").one())
    .pipe(Effect.andThen(Option.fromNullable));
  const post = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

  return { post, team };
});

export const findLockedAccessiblePost = Effect.fn("locking.findLockedAccessiblePost.client")(
  function* ({ postId, ctx }: FindLockedAccessiblePostOptions) {
    const tx = yield* TransactionService;

    const postQuery = inAccessibleTeamBySession(ctx)(
      builder.teamMessageBoardPost.where("id", "=", postId),
    ).one();
    const candidate = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

    yield* lockPostRow(candidate.id);

    return yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));
  },
);

interface FindLockedPostByTeamSlugOptions {
  postId: string;
  teamSlug: string;
  ctx: SessionCtx;
}

export const findLockedOwnedPostByTeamSlug = Effect.fn(
  "locking.findLockedOwnedPostByTeamSlug.client",
)(function* ({ postId, teamSlug, ctx }: FindLockedPostByTeamSlugOptions) {
  const tx = yield* TransactionService;

  const team = yield* findLockedAccessibleTeamBySlug({ teamSlug, ctx, access: "member" });
  const postQuery = builder.teamMessageBoardPost
    .where("id", "=", postId)
    .where("teamId", "=", team.id)
    .where("authorId", "=", ctx.memberId)
    .one();
  const candidate = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* lockPostRow(candidate.id);

  const post = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

  return { post, team };
});

export const findLockedDeletablePostByTeamSlug = Effect.fn(
  "locking.findLockedDeletablePostByTeamSlug.client",
)(function* ({ postId, teamSlug, ctx }: FindLockedPostByTeamSlugOptions) {
  const tx = yield* TransactionService;

  const team = yield* findLockedAccessibleTeamBySlug({ teamSlug, ctx, access: "member" });
  const postQuery = builder.teamMessageBoardPost
    .where("id", "=", postId)
    .where("teamId", "=", team.id)
    .one();
  const candidate = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* lockPostRow(candidate.id);

  const post = yield* tx.run(postQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* assertPostDeletable({ post, ctx });

  return { post, team };
});

interface FindLockedCommentPostOptions {
  commentId: string;
  ctx: SessionCtx;
}

export const findLockedCommentPost = Effect.fn("locking.findLockedCommentPost.client")(function* ({
  commentId,
  ctx,
}: FindLockedCommentPostOptions) {
  const tx = yield* TransactionService;

  const commentQuery = inAccessiblePostBySession(ctx)(
    builder.teamMessageBoardPostComment.where("id", "=", commentId),
  )
    .related("post")
    .one();
  const candidate = yield* tx.run(commentQuery).pipe(Effect.andThen(Option.fromNullable));

  yield* lockPostRow(yield* Option.fromNullable(candidate.postId));

  const comment = yield* tx.run(commentQuery).pipe(Effect.andThen(Option.fromNullable));
  const post = yield* Option.fromNullable(comment.post);

  return { comment: { ...comment, postId: post.id }, post };
});

export const findLockedCircleMessage = Effect.fn("locking.findLockedCircleMessage.client")(
  function* ({ commentId, ctx }: FindLockedCommentPostOptions) {
    const tx = yield* TransactionService;

    const messageQuery = builder.teamMessageBoardPostComment
      .where("id", "=", commentId)
      .where(({ or, exists }) =>
        or(
          exists("team", hasActiveTeamMemberBySession(ctx)),
          exists("post", inAccessibleTeamBySession(ctx)),
        ),
      )
      .related("post")
      .one();
    const candidate = yield* tx.run(messageQuery).pipe(Effect.andThen(Option.fromNullable));
    const teamId = yield* Option.fromNullable(candidate.teamId ?? candidate.post?.teamId);

    yield* lockTeamRow(teamId);
    yield* Effect.transposeMapOption(Option.fromNullable(candidate.postId), lockPostRow);

    const comment = yield* tx.run(messageQuery).pipe(Effect.andThen(Option.fromNullable));

    return { comment, teamId, post: Option.fromNullable(comment.post) };
  },
);

interface FindLockedAccessibleMessageOptions {
  messageId: string;
  ctx: SessionCtx;
}

export const findLockedAccessibleMessage = Effect.fn("locking.findLockedAccessibleMessage.client")(
  function* ({ messageId, ctx }: FindLockedAccessibleMessageOptions) {
    const tx = yield* TransactionService;

    const messageQuery = builder.memberChatMessage
      .where("id", "=", messageId)
      .where(({ or, exists }) =>
        or(exists("fromMember", isMemberFull(ctx)), exists("toMember", isMemberFull(ctx))),
      )
      .one();
    const candidate = yield* tx.run(messageQuery).pipe(Effect.andThen(Option.fromNullable));

    yield* lockConversationPair({
      fromMemberId: candidate.fromMemberId,
      toMemberId: candidate.toMemberId,
    });

    return yield* tx.run(messageQuery).pipe(Effect.andThen(Option.fromNullable));
  },
);
