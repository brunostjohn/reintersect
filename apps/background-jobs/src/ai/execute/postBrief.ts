import type { ExecuteSystemEventData } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService, teamAccessibleBy } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { promptContextValue } from "#ai/prompts/index";
import { connectSharedReplyWhere } from "#services/connectedCircles";
import { EXECUTE_BRIEF_MAX_REPLIES } from "./budget";
import { actorLabel, briefText, composeBrief, personLabel } from "./text";

export class PostBriefUnavailableError extends Schema.TaggedError<PostBriefUnavailableError>()(
  "PostBriefUnavailableError",
  {
    postId: Schema.String,
    reason: Schema.Literal("post-missing", "access-revoked"),
  },
) {}

export interface LoadPostBriefOptions {
  readonly owner: { readonly memberId: string; readonly orgId: string };
  readonly postId: string;
  readonly asOf: Date;
  readonly focusReplyId?: ExecuteSystemEventData["focusReplyId"];
  readonly note?: ExecuteSystemEventData["note"];
  readonly requesterMemberId: string | null;
  readonly sharedRepliesOnly?: boolean;
}

const userName = { select: { user: { select: { firstName: true, lastName: true } } } } as const;

const replySelect = {
  id: true,
  repliesToId: true,
  content: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

export const loadPostBrief = Effect.fn("ai.postBrief.load")(function* ({
  owner,
  postId,
  asOf,
  focusReplyId,
  note,
  requesterMemberId,
  sharedRepliesOnly = false,
}: LoadPostBriefOptions) {
  const db = yield* PrismaService;

  const unavailable = (reason: PostBriefUnavailableError["reason"]) =>
    new PostBriefUnavailableError({ postId, reason });

  yield* Effect.annotateCurrentSpan({ "reintersect.post.id": postId });

  const ownerUser = yield* db.member
    .findUnique({ where: { id: owner.memberId, deactivated: false }, select: { userId: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({ onNone: () => unavailable("access-revoked"), onSome: Effect.succeed }),
      ),
    );
  const session = { memberId: owner.memberId, orgId: owner.orgId, userId: ownerUser.userId };

  const accessiblePost = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: postId, team: teamAccessibleBy(session) },
      select: {
        id: true,
        title: true,
        content: true,
        createdAt: true,
        currentDecisionId: true,
        team: { select: { id: true, name: true, slug: true } },
        author: { select: ACTOR_IDENTITY_SELECT },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const post = yield* Option.match(accessiblePost, {
    onSome: Effect.succeed,
    onNone: () =>
      db.teamMessageBoardPost.findUnique({ where: { id: postId }, select: { id: true } }).pipe(
        Effect.map(Option.fromNullable),
        Effect.flatMap(
          Option.match({
            onNone: () => unavailable("post-missing"),
            onSome: () => unavailable("access-revoked"),
          }),
        ),
      ),
  });

  const asOfReplies = { postId: post.id, createdAt: { lte: asOf } };
  const listedReplies = {
    ...asOfReplies,
    ...(sharedRepliesOnly ? connectSharedReplyWhere(Option.fromNullable(focusReplyId)) : {}),
  };
  const [replyRows, focusRow, total, decision, requester] = yield* Effect.all([
    db.teamMessageBoardPostComment.findMany({
      where: listedReplies,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: EXECUTE_BRIEF_MAX_REPLIES + 1,
      select: replySelect,
    }),
    Effect.transposeMapOption(Option.fromNullable(focusReplyId), (replyId) =>
      db.teamMessageBoardPostComment
        .findFirst({ where: { ...asOfReplies, id: replyId }, select: replySelect })
        .pipe(Effect.map(Option.fromNullable)),
    ).pipe(Effect.map(Option.flatten)),
    db.teamMessageBoardPostComment.count({ where: listedReplies }),
    Effect.transposeMapOption(Option.fromNullable(post.currentDecisionId), () =>
      db.teamMessageBoardPostDecision
        .findFirst({
          where: { postId: post.id, createdAt: { lte: asOf } },
          orderBy: { createdAt: "desc" },
          select: { titleText: true, summaryText: true, createdAt: true },
        })
        .pipe(Effect.map(Option.fromNullable)),
    ).pipe(Effect.map(Option.flatten)),
    Effect.transposeMapOption(Option.fromNullable(requesterMemberId), (memberId) =>
      db.member
        .findUnique({ where: { id: memberId }, select: { user: userName.select.user } })
        .pipe(Effect.map(Option.fromNullable)),
    ).pipe(Effect.map(Option.flatten)),
  ]);

  const toBriefReply = (reply: (typeof replyRows)[number]) => ({
    id: reply.id,
    parentId: reply.repliesToId,
    author: actorLabel(reply.author),
    createdAt: reply.createdAt,
    body: briefText(agentDocToMarkdown(reply.content)),
  });

  return composeBrief({
    requester: personLabel(Option.getOrUndefined(requester)?.user),
    asOf,
    post: {
      id: post.id,
      title: briefText(agentDocToMarkdown(post.title)),
      body: briefText(agentDocToMarkdown(post.content)),
      author: actorLabel(post.author),
      createdAt: post.createdAt,
      circle: { id: post.team.id, name: promptContextValue(post.team.name), slug: post.team.slug },
    },
    replies: { rows: Array.map(replyRows, toBriefReply), total },
    focus: Option.map(focusRow, toBriefReply),
    decision: Option.map(decision, (record) => ({
      title: briefText(record.titleText),
      summary: briefText(record.summaryText),
      recordedAt: record.createdAt,
    })),
    note: Option.map(Option.fromNullable(note), (value) =>
      briefText(agentDocToMarkdown(value as JSONContent)),
    ),
  });
});
