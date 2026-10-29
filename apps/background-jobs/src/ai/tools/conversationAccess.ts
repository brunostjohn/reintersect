import type { Prisma } from "@reintersect/database";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { PrismaService } from "@reintersect/database";
import { AGENT_MESSAGE_DOCUMENT_ID_PREFIX, CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { callerChatReaders } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { INDEXABLE_CALL_WHERE } from "#jobs/meilisearch/callTranscriptDocuments";
import { activeCircleWhere } from "#services/reintersectSearch/access";

export interface CallRecapTarget {
  readonly postId: string;
  readonly teamSlug: string;
}

export const agentConversationAccessWhere = (subject: ReintersectSearchSubject) =>
  ({
    deletedAt: null,
    parentId: null,
    organizationId: subject.orgId,
    OR: [
      { memberId: subject.memberId },
      { participants: { some: { memberId: subject.memberId } } },
      { sharedWithMembers: { some: { memberId: subject.memberId } } },
      { sharedWithCircles: { some: { team: activeCircleWhere(subject) } } },
    ],
  }) satisfies Prisma.MemberAgentConversationWhereInput;

export const agentMessagesAccess = Effect.fn("ai.conversationAccess.agentMessagesAccess")(
  function* () {
    const user = yield* CurrentUser;
    const db = yield* PrismaService;

    const readers = yield* callerChatReaders;
    const circleIds = yield* Option.match(readers, {
      onNone: () =>
        withSafeToolFailure(
          db.team.findMany({ where: activeCircleWhere(user), select: { id: true } }),
        ).pipe(Effect.map((circles) => Array.map(circles, ({ id }) => id))),
      onSome: (chat) => Effect.succeed(chat.circleIds),
    });

    return { circleIds, memberId: user.memberId, orgId: user.orgId };
  },
);

export const circleSlugsForPosts = Effect.fn("ai.conversationAccess.circleSlugsForPosts")(
  function* (postIds: ReadonlyArray<string>) {
    if (postIds.length === 0) return HashMap.empty<string, string>();

    const user = yield* CurrentUser;
    const db = yield* PrismaService;

    const posts = yield* withSafeToolFailure(
      db.teamMessageBoardPost.findMany({
        where: { id: { in: [...postIds] }, team: activeCircleWhere(user) },
        select: { id: true, team: { select: { slug: true } } },
      }),
    );

    return HashMap.fromIterable(Array.map(posts, ({ id, team }) => [id, team.slug] as const));
  },
);

export const callRecapTargets = Effect.fn("ai.conversationAccess.callRecapTargets")(function* (
  callIds: ReadonlyArray<string>,
) {
  if (callIds.length === 0) return HashMap.empty<string, CallRecapTarget>();

  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  const calls = yield* withSafeToolFailure(
    db.call.findMany({
      where: {
        ...INDEXABLE_CALL_WHERE,
        id: { in: [...callIds] },
        organizationId: user.orgId,
        team: activeCircleWhere(user),
      },
      select: { id: true, postId: true, team: { select: { slug: true } } },
    }),
  );

  return HashMap.fromIterable(
    Array.filterMap(calls, ({ id, postId, team }) =>
      Option.map(
        Option.all({ postId: Option.fromNullable(postId), team: Option.fromNullable(team) }),
        (scope) =>
          [
            id,
            { postId: scope.postId, teamSlug: scope.team.slug } satisfies CallRecapTarget,
          ] as const,
      ),
    ),
  );
});

export const rawMessageId = (documentId: string) =>
  pipe(
    Object.values(AGENT_MESSAGE_DOCUMENT_ID_PREFIX),
    Array.findFirst((prefix) => documentId.startsWith(prefix)),
    Option.match({ onNone: () => documentId, onSome: (prefix) => documentId.slice(prefix.length) }),
  );

export interface MessageWindowOptions {
  readonly aroundIndex: Option.Option<number>;
  readonly limit: number;
  readonly total: number;
}

export const messageWindow = ({ aroundIndex, limit, total }: MessageWindowOptions) => {
  const last = Math.max(0, total - limit);
  const start = Option.match(aroundIndex, {
    onNone: () => last,
    onSome: (index) => Math.min(Math.max(0, index - Math.floor(limit / 2)), last),
  });
  const end = Math.min(start + limit, total);

  return { start, end, hasEarlier: start > 0, hasLater: end < total };
};
