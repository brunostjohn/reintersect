import type { ExecuteSystemEventData } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService, teamAccessibleBy } from "@reintersect/database";
import { circleAgentReader, isCircleAgentReader } from "@reintersect/database/circleAgent";
import { conversationTitleText } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { AGENT_MESSAGE_BUDGETS, loadAgentMessages } from "#ai/agentMessages/index";
import {
  AGENT_MESSAGE_REPLY_SELECT,
  postMessageInput,
  replyMessageInput,
} from "#ai/agentMessages/inputs";
import { promptContextValue } from "#ai/prompts/index";
import { type Audience, ToolAudience } from "#ai/tools/audience";
import {
  CARD_SUMMARY_SELECT,
  type CardSummaryRow,
  cardTitle,
  compactCard,
} from "#ai/tools/conversationCard";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { connectSharedReplyWhere } from "#services/connectedCircles";
import { EXECUTE_BRIEF_MAX_REPLIES } from "./budget";
import { loadStreamWindow } from "./streamWindow";
import { actorLabel, briefText, composeBrief, personLabel } from "./text";

export class PostBriefUnavailableError extends Schema.TaggedError<PostBriefUnavailableError>()(
  "PostBriefUnavailableError",
  {
    postId: Schema.String,
    reason: Schema.Literal("post-missing", "access-revoked"),
  },
) {}

export interface LoadPostBriefOptions {
  readonly audience?: Audience;
  readonly owner: {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId?: string;
    readonly grantCircleId?: string;
  };
  readonly postId: string;
  readonly asOf: Date;
  readonly focusReplyId?: ExecuteSystemEventData["focusReplyId"];
  readonly note?: ExecuteSystemEventData["note"];
  readonly requesterMemberId: string | null;
  readonly sharedRepliesOnly?: boolean;
  readonly streamWindowBefore?: string;
  readonly surfaced?: boolean;
}

const userName = { select: { user: { select: { firstName: true, lastName: true } } } } as const;

const replySelect = { ...AGENT_MESSAGE_REPLY_SELECT, repliesToId: true } as const;

const briefCard = (card: CardSummaryRow) => {
  const compact = compactCard(card);

  return {
    ...compact,
    phaseChangedAt: card.phaseChangedAt,
    status: promptContextValue(compact.status),
    whereStands: Option.getOrNull(Option.map(Option.fromNullable(compact.whereStands), briefText)),
    waitingOn: Array.map(compact.waitingOn, promptContextValue),
    waitingWhy: Option.getOrNull(Option.map(Option.fromNullable(compact.waitingWhy), briefText)),
    agreedStatement: Option.getOrNull(
      Option.map(Option.fromNullable(compact.agreedStatement), briefText),
    ),
  };
};

export const loadPostBrief = Effect.fn("ai.postBrief.load")(function* ({
  audience: givenAudience,
  owner,
  postId,
  asOf,
  focusReplyId,
  note,
  requesterMemberId,
  sharedRepliesOnly = false,
  streamWindowBefore,
  surfaced = false,
}: LoadPostBriefOptions) {
  const db = yield* PrismaService;
  const toolAudience = yield* ToolAudience;

  const audience = givenAudience ?? toolAudience;
  const unavailable = (reason: PostBriefUnavailableError["reason"]) =>
    new PostBriefUnavailableError({ postId, reason });

  yield* Effect.annotateCurrentSpan({ "reintersect.post.id": postId });

  const reader = pipe(
    Option.fromNullable(owner.userId),
    Option.filter((userId) => isCircleAgentReader({ memberId: owner.memberId, userId })),
    Option.map(() => circleAgentReader(owner)),
  );
  const session = yield* Option.match(reader, {
    onSome: Effect.succeed,
    onNone: () =>
      db.member
        .findUnique({
          where: { id: owner.memberId, deactivated: false },
          select: { userId: true },
        })
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.flatMap(
            Option.match({
              onNone: () => unavailable("access-revoked"),
              onSome: ({ userId }) =>
                Effect.succeed({ memberId: owner.memberId, orgId: owner.orgId, userId }),
            }),
          ),
        ),
  });

  const accessiblePost = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: postId, team: teamAccessibleBy(session) },
      select: {
        id: true,
        title: true,
        aiGeneratedTitle: true,
        content: true,
        createdAt: true,
        currentDecisionId: true,
        fromChat: true,
        card: { select: CARD_SUMMARY_SELECT },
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

  const asOfReplies = { ...PUBLISHED_COMMENT, postId: post.id, createdAt: { lte: asOf } };
  const listedReplies = {
    ...asOfReplies,
    ...(sharedRepliesOnly ? connectSharedReplyWhere(Option.fromNullable(focusReplyId)) : {}),
  };
  const [newestRows, openingRow, focusRow, total, decision, requester, streamWindow] =
    yield* Effect.all([
      db.teamMessageBoardPostComment.findMany({
        where: listedReplies,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: EXECUTE_BRIEF_MAX_REPLIES,
        select: replySelect,
      }),
      Effect.transposeMapOption(
        Option.liftPredicate(post, ({ fromChat }) => fromChat),
        () =>
          db.teamMessageBoardPostComment
            .findFirst({
              where: listedReplies,
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: replySelect,
            })
            .pipe(Effect.map(Option.fromNullable)),
      ).pipe(Effect.map(Option.flatten)),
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
      Option.match(Option.fromNullable(streamWindowBefore), {
        onNone: () => Effect.succeed([]),
        onSome: (messageId) =>
          loadStreamWindow({
            asOf,
            messageId,
            sharedRepliesOnly,
            teamId: post.team.id,
            audience,
            viewer: session,
          }),
      }),
    ]);
  const replyRows = Array.reverse(newestRows);
  const card = Option.fromNullable(post.card);
  const listedRows = Array.dedupeWith(
    [...replyRows, ...Option.toArray(openingRow), ...Option.toArray(focusRow)],
    (left, right) => left.id === right.id,
  );
  const messages = yield* loadAgentMessages({
    rows: [postMessageInput(post), ...Array.map(listedRows, replyMessageInput)],
    audience,
    viewer: Option.some(session),
    budget: AGENT_MESSAGE_BUDGETS.brief,
    replyScope: { circleId: post.team.id, sharedOnly: sharedRepliesOnly },
  });
  const rendered = HashMap.fromIterable(
    Array.map(messages, (message) => [message.id, message] as const),
  );
  const bodyOf = (id: string) =>
    Option.match(HashMap.get(rendered, id), { onNone: () => "", onSome: ({ body }) => body });
  const headerOf = (id: string) =>
    Option.match(HashMap.get(rendered, id), { onNone: () => "", onSome: ({ header }) => header });
  const notesOf = (id: string) =>
    Option.match(
      Option.filter(HashMap.get(rendered, id), () => surfaced),
      {
        onNone: () => Array.empty<string>(),
        onSome: ({ notes }) => notes,
      },
    );

  const toBriefReply = (reply: (typeof replyRows)[number]) => ({
    id: reply.id,
    parentId: reply.repliesToId,
    author: actorLabel(reply.author),
    createdAt: reply.saidAt ?? reply.createdAt,
    header: headerOf(reply.id),
    body: bodyOf(reply.id),
    surfaced: notesOf(reply.id),
  });

  return composeBrief({
    requester: personLabel(Option.getOrUndefined(requester)?.user),
    asOf,
    post: {
      id: post.id,
      title: briefText(
        pipe(
          Option.flatMap(card, cardTitle),
          Option.orElse(() =>
            conversationTitleText({
              written: agentDocToMarkdown(post.title),
              machine: post.aiGeneratedTitle,
            }),
          ),
          Option.getOrElse(() => ""),
        ),
      ),
      body: bodyOf(post.id),
      author: actorLabel(post.author),
      createdAt: post.createdAt,
      fromChat: post.fromChat,
      circle: { id: post.team.id, name: promptContextValue(post.team.name), slug: post.team.slug },
    },
    card: Option.map(card, briefCard),
    opening: Option.map(openingRow, toBriefReply),
    replies: { rows: Array.map(replyRows, toBriefReply), total },
    focus: Option.map(focusRow, toBriefReply),
    streamWindow: Array.map(streamWindow, (message) => ({
      ...message,
      surfaced: surfaced ? message.surfaced : [],
    })),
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
