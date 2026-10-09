import type { Prisma } from "@reintersect/database/generatedClient";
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

export const visiblePostsWhere = ({ teamId, until, publicPostId }: ViewVisibility) =>
  ({
    teamId,
    appStreamId: null,
    author: { kind: { notIn: ["app", "agent"] } },
    ...createdUntil(until),
    ...Option.match(publicPostId, { onNone: () => ({}), onSome: (id) => ({ AND: [{ id }] }) }),
  }) satisfies Prisma.TeamMessageBoardPostWhereInput;

export const visibleReplyFields = (until: Option.Option<Date>) =>
  ({
    internal: false,
    author: { kind: { not: "agent" } },
    OR: [
      { repliesToId: null },
      { repliesTo: { internal: false, author: { kind: { not: "agent" } } } },
    ],
    ...createdUntil(until),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const visibleReplyWhere = (visibility: ViewVisibility) =>
  ({
    post: visiblePostsWhere(visibility),
    event: { is: { kind: "reply" } },
    ...visibleReplyFields(visibility.until),
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export interface ViewConversationScope {
  readonly visibility: ViewVisibility;
  readonly postId: string;
}

const visibleReplyOf = ({ visibility, postId }: ViewConversationScope) =>
  ({
    postId,
    ...visibleReplyFields(visibility.until),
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
              ...visibleReplyFields(visibility.until),
            },
          },
        ],
      },
      visibleCallEventWhere(visibility),
    ],
  } satisfies Prisma.TeamMessageBoardPostEventWhereInput;
};

export const conversationNotFound = () =>
  new NotFoundError({ message: "The conversation is not part of this circle" });
