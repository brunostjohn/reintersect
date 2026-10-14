import type { ActorKind, Prisma } from "@reintersect/database/generatedClient";
import { ULID_LENGTH, withUlidTimestamp } from "@reintersect/database/ulid";
import { NotFoundError } from "@reintersect/effect/errors";
import { Option } from "effect";

export interface ViewVisibility {
  readonly teamId: string;
  readonly until: Option.Option<Date>;
  readonly publicPostId: Option.Option<string>;
}

const ULID_FLOOR = "0".repeat(ULID_LENGTH);

export const createdUntil = (until: Option.Option<Date>) =>
  Option.match(until, {
    onNone: () => ({}),
    onSome: (date) => ({ createdAt: { lte: date } }),
  });

interface CreatedWithinOptions {
  readonly until: Option.Option<Date>;
  readonly createdAt: Date;
}

const createdWithin = ({ until, createdAt }: CreatedWithinOptions) =>
  !Option.exists(until, (date) => createdAt.getTime() > date.getTime());

const eventsUntil = (until: Option.Option<Date>) =>
  Option.match(until, {
    onNone: () => ({}),
    onSome: (date) => ({ id: { lt: withUlidTimestamp(ULID_FLOOR, date.getTime() + 1) } }),
  });

export const CHAT_LOCAL_AUTHOR_KINDS = [
  "app",
  "agent",
  "imported",
] as const satisfies ReadonlyArray<ActorKind>;

export const visibleChatMessageFields = (until: Option.Option<Date>) =>
  ({
    internal: false,
    streamEntry: { isNot: null },
    author: { kind: { notIn: [...CHAT_LOCAL_AUTHOR_KINDS] } },
    ...createdUntil(until),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const PERSON_POST_AUTHOR_WHERE = {
  kind: { notIn: ["app", "agent"] },
} satisfies Prisma.ActorWhereInput;

export const visiblePostsWhere = ({ teamId, until, publicPostId }: ViewVisibility) =>
  ({
    teamId,
    appStreamId: null,
    mergedIntoPostId: null,
    OR: [
      { author: PERSON_POST_AUTHOR_WHERE },
      { fromChat: true, comments: { some: visibleChatMessageFields(until) } },
    ],
    ...createdUntil(until),
    ...Option.match(publicPostId, { onNone: () => ({}), onSome: (id) => ({ AND: [{ id }] }) }),
  }) satisfies Prisma.TeamMessageBoardPostWhereInput;

export const visibleChatMessageWhere = ({ teamId, until, publicPostId }: ViewVisibility) =>
  ({
    teamId,
    ...visibleChatMessageFields(until),
    OR: [{ postId: null }, { post: { is: { appStreamId: null } } }],
    ...Option.match(publicPostId, {
      onNone: () => ({}),
      onSome: (postId) => ({ AND: [{ postId }] }),
    }),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export type ViewReplyBounds = Pick<ViewVisibility, "until" | "publicPostId">;

const mirroredWhenChatBorn = (publicPostId: Option.Option<string>) =>
  Option.match(publicPostId, {
    onSome: () => ({}),
    onNone: () => ({
      AND: [
        {
          OR: [
            { post: { is: { fromChat: false } } },
            { author: { kind: { notIn: [...CHAT_LOCAL_AUTHOR_KINDS] } } },
          ],
        },
      ],
    }),
  });

export const visibleReplyFields = ({ until, publicPostId }: ViewReplyBounds) =>
  ({
    internal: false,
    author: { kind: { not: "agent" } },
    OR: [
      { repliesToId: null },
      { repliesTo: { internal: false, author: { kind: { not: "agent" } } } },
    ],
    ...mirroredWhenChatBorn(publicPostId),
    ...createdUntil(until),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const visibleReplyWhere = (visibility: ViewVisibility) =>
  ({
    post: visiblePostsWhere(visibility),
    event: { is: { kind: "reply" } },
    ...visibleReplyFields(visibility),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export interface ViewConversationScope {
  readonly visibility: ViewVisibility;
  readonly postId: string;
}

const visibleReplyOf = ({ visibility, postId }: ViewConversationScope) =>
  ({
    postId,
    ...visibleReplyFields(visibility),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const visibleRepliesWhere = (scope: ViewConversationScope) =>
  ({
    ...visibleReplyOf(scope),
    event: { is: { rootPostId: scope.postId, kind: "reply" } },
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const visibleDecisionWhere = ({ until, publicPostId }: ViewVisibility) =>
  ({
    ...Option.match(publicPostId, { onNone: () => ({ crossable: true }), onSome: () => ({}) }),
    ...createdUntil(until),
  }) satisfies Prisma.TeamMessageBoardPostDecisionWhereInput;

interface ViewDecisionFacts {
  readonly crossable: boolean;
  readonly createdAt: Date;
}

export interface DecisionVisibleOptions {
  readonly visibility: ViewVisibility;
  readonly decision: ViewDecisionFacts;
}

export const decisionVisible = ({ visibility, decision }: DecisionVisibleOptions) =>
  (decision.crossable || Option.isSome(visibility.publicPostId)) &&
  createdWithin({ until: visibility.until, createdAt: decision.createdAt });

const NO_CALLS = { AND: [{ id: { in: [] } }] } satisfies Prisma.CallWhereInput &
  Prisma.ConnectCallMirrorWhereInput;

export const visibleCallWhere = (visibility: ViewVisibility) =>
  ({
    teamId: visibility.teamId,
    post: visiblePostsWhere(visibility),
    ...createdUntil(visibility.until),
    ...Option.match(visibility.publicPostId, { onNone: () => ({}), onSome: () => NO_CALLS }),
  }) satisfies Prisma.CallWhereInput & Prisma.ConnectCallMirrorWhereInput;

const VIEW_CALL_EVENT_KINDS = ["callStarted", "callEnded", "callMoved"] as const;

const visibleCallEventWhere = (visibility: ViewVisibility) =>
  ({
    kind: { in: [...VIEW_CALL_EVENT_KINDS] },
    OR: [
      { call: { ...visibleCallWhere(visibility), status: { not: "cancelled" } } },
      { callMirror: { ...visibleCallWhere(visibility), status: { not: "cancelled" } } },
    ],
  }) satisfies Prisma.TeamMessageBoardPostEventWhereInput;

export const visibleThreadWhere = (scope: ViewConversationScope) => {
  const { visibility } = scope;

  return {
    rootPostId: scope.postId,
    rootPost: visiblePostsWhere(visibility),
    ...eventsUntil(visibility.until),
    OR: [
      { kind: "reply", reply: visibleReplyOf(scope) },
      {
        kind: { in: ["postResolved", "postDecisionUpdated"] },
        OR: [{ decisionId: null }, { decision: { is: visibleDecisionWhere(visibility) } }],
      },
      {
        kind: "postMentioned",
        sourcePost: visiblePostsWhere(visibility),
        OR: [
          { sourceCommentId: null },
          {
            sourceComment: {
              event: { is: { kind: "reply" } },
              ...visibleReplyFields(visibility),
            },
          },
        ],
      },
      visibleCallEventWhere(visibility),
    ],
  } satisfies Prisma.TeamMessageBoardPostEventWhereInput;
};

export const visibleCommentWhere = (visibility: ViewVisibility) =>
  ({
    OR: [visibleReplyWhere(visibility), visibleChatMessageWhere(visibility)],
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export interface ViewStreamScope {
  readonly visibility: ViewVisibility;
  readonly conversationId: Option.Option<string>;
}

const visibleStreamCallWhere = (visibility: ViewVisibility) =>
  ({
    ...visibleCallWhere(visibility),
    status: { not: "cancelled" },
  }) satisfies Prisma.CallWhereInput;

export const visibleStreamWhere = ({ visibility, conversationId }: ViewStreamScope) => {
  const message = visibleChatMessageWhere(visibility);
  const call = visibleStreamCallWhere(visibility);

  return {
    teamId: visibility.teamId,
    ...createdUntil(visibility.until),
    OR: Option.match(conversationId, {
      onNone: (): Array<Prisma.CircleStreamEntryWhereInput> => [
        { kind: "message", message: { is: message } },
        { kind: "conversation", post: { is: visiblePostsWhere(visibility) } },
        { kind: "call", call: { is: call } },
      ],
      onSome: (postId): Array<Prisma.CircleStreamEntryWhereInput> => [
        { kind: "message", message: { is: { ...message, postId } } },
        { kind: "call", call: { is: { ...call, postId } } },
      ],
    }),
  } satisfies Prisma.CircleStreamEntryWhereInput;
};

export const conversationNotFound = () =>
  new NotFoundError({ message: "The conversation is not part of this circle" });
