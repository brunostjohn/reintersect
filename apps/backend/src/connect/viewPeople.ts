import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewPeer } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, pipe, Record } from "effect";
import { DbError } from "#errors/index";
import { toViewAuthor } from "./viewSummary";
import {
  PERSON_POST_AUTHOR_WHERE,
  visibleCommentWhere,
  visiblePostsWhere,
  visibleReplyFields,
} from "./viewVisibility";

export const VIEW_MEMBER_LIMIT = 8;

export const VIEW_PARTICIPANT_LIMIT = 3;

export const VIEW_RECENT_AUTHOR_LIMIT = 10;

type ViewPeerRow = ViewContext["peers"][number];

const VIEW_PEER_STATUSES = ["active", "paused", "disconnected"] as const satisfies ReadonlyArray<
  ViewPeerRow["status"]
>;

const isViewPeerStatus = (
  status: ViewPeerRow["status"],
): status is (typeof VIEW_PEER_STATUSES)[number] => Array.contains(VIEW_PEER_STATUSES, status);

export const viewPeers = (peers: ReadonlyArray<ViewPeerRow>) =>
  Array.filterMap(peers, ({ id, organizationId, displayName, kind, status, avatarUrl }) =>
    Option.map(
      Option.liftPredicate(status, isViewPeerStatus),
      (visible): ConnectViewPeer => ({
        id,
        organizationId,
        name: displayName,
        kind,
        status: visible,
        avatarUrl,
      }),
    ),
  );

export const loadViewMembers = Effect.fn("connect.view.members")(function* (context: ViewContext) {
  const db = yield* PrismaService;

  const where = {
    teamId: context.circle.id,
    disabled: false,
    member: { deactivated: false },
  } satisfies Prisma.TeamMemberWhereInput;

  const [memberCount, rows] = yield* Effect.all(
    [
      db.teamMember.count({ where }),
      db.teamMember.findMany({
        where,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: VIEW_MEMBER_LIMIT,
        select: { member: { select: { actor: { select: ACTOR_IDENTITY_SELECT } } } },
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(() => new DbError({ message: "Failed to load the circle members" })));

  return {
    memberCount,
    members: Array.filterMap(rows, ({ member }) =>
      Option.map(Option.fromNullable(member.actor), (author) => toViewAuthor({ author, context })),
    ),
  };
});

const participantsFailure = () =>
  new DbError({ message: "Failed to load the conversation participants" });

interface ReplyCountRow {
  readonly postId: string;
  readonly authorId: string;
  readonly _count: { readonly _all: number };
}

const byReplyCount = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (row: ReplyCountRow) => row._count._all),
  Order.mapInput(Order.string, (row: ReplyCountRow) => row.authorId),
);

export interface LoadViewParticipantsOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly context: ViewContext;
}

export const loadViewParticipants = Effect.fn("connect.view.participants")(function* ({
  postIds,
  context,
}: LoadViewParticipantsOptions) {
  const db = yield* PrismaService;

  const counts = yield* db.teamMessageBoardPostComment
    .groupBy({
      by: ["postId", "authorId"],
      where: {
        postId: { in: [...postIds] },
        event: { is: { kind: "reply" } },
        ...visibleReplyFields(context.visibility),
      },
      _count: { _all: true },
    })
    .pipe(Effect.mapError(participantsFailure));
  const topAuthorIds = pipe(
    Array.filterMap(counts, (row) =>
      Option.map(Option.fromNullable(row.postId), (postId) => ({ ...row, postId })),
    ),
    Array.sort(byReplyCount),
    Array.groupBy(({ postId }) => postId),
    Record.map((rows) =>
      Array.take(
        Array.map(rows, ({ authorId }) => authorId),
        VIEW_PARTICIPANT_LIMIT,
      ),
    ),
  );

  const actors = yield* db.actor
    .findMany({
      where: { id: { in: Array.dedupe(Array.flatten(Record.values(topAuthorIds))) } },
      select: ACTOR_IDENTITY_SELECT,
    })
    .pipe(Effect.mapError(participantsFailure));
  const authors = HashMap.fromIterable(
    Array.map(actors, (actor) => [actor.id, toViewAuthor({ author: actor, context })] as const),
  );

  return HashMap.fromIterable(
    Array.map(
      Record.toEntries(topAuthorIds),
      ([postId, authorIds]) =>
        [postId, Array.filterMap(authorIds, (authorId) => HashMap.get(authors, authorId))] as const,
    ),
  );
});

const recentAuthorsFailure = () => new DbError({ message: "Failed to load the recent authors" });

interface AuthorActivityRow {
  readonly authorId: string;
  readonly _max: { readonly createdAt: Date | null };
}

const byLatestActivity = Order.mapInput(
  Order.reverse(Order.number),
  (row: AuthorActivityRow) => row._max.createdAt?.getTime() ?? 0,
);

export const loadViewRecentAuthors = Effect.fn("connect.view.recentAuthors")(function* (
  context: ViewContext,
) {
  const db = yield* PrismaService;

  const [postAuthors, replyAuthors] = yield* Effect.all(
    [
      db.teamMessageBoardPost.groupBy({
        by: ["authorId"],
        where: { ...visiblePostsWhere(context.visibility), author: PERSON_POST_AUTHOR_WHERE },
        _max: { createdAt: true },
        orderBy: { _max: { createdAt: "desc" } },
        take: VIEW_RECENT_AUTHOR_LIMIT,
      }),
      db.teamMessageBoardPostComment.groupBy({
        by: ["authorId"],
        where: visibleCommentWhere(context.visibility),
        _max: { createdAt: true },
        orderBy: { _max: { createdAt: "desc" } },
        take: VIEW_RECENT_AUTHOR_LIMIT,
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(recentAuthorsFailure));
  const authorIds = pipe(
    Array.sort([...postAuthors, ...replyAuthors], byLatestActivity),
    Array.map(({ authorId }) => authorId),
    Array.dedupe,
    Array.take(VIEW_RECENT_AUTHOR_LIMIT),
  );

  const actors = yield* db.actor
    .findMany({ where: { id: { in: authorIds } }, select: ACTOR_IDENTITY_SELECT })
    .pipe(Effect.mapError(recentAuthorsFailure));
  const authors = HashMap.fromIterable(
    Array.map(actors, (actor) => [actor.id, toViewAuthor({ author: actor, context })] as const),
  );

  return Array.filterMap(authorIds, (authorId) => HashMap.get(authors, authorId));
});
