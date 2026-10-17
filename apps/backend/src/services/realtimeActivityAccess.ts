import type { ActivitySession, Prisma } from "@reintersect/database";
import {
  activeSessionMemberWhere,
  agentConversationAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import { memberPresence, memberPresenceSelect } from "@reintersect/database/turnState";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";

export type { ActivitySession } from "@reintersect/database";
export {
  agentConversationAccessibleBy,
  agentConversationWritableBy,
} from "@reintersect/database";

export interface CommentTypingTarget {
  postId: string;
  commentId: string;
}

const toDbError = (message: string) => () => new DbError({ message });

const activeOrgMemberWhere = (
  memberIds: readonly string[],
  session: ActivitySession,
): Prisma.MemberWhereInput => ({
  id: { in: [...memberIds] },
  organizationId: session.orgId,
  deactivated: false,
});

const postAccessibleBy = (session: ActivitySession): Prisma.TeamMessageBoardPostWhereInput => ({
  team: teamAccessibleBy(session),
});

const topLevelCommentAccessibleBy = (
  session: ActivitySession,
): Prisma.TeamMessageBoardPostCommentWhereInput => ({
  repliesToId: null,
  post: postAccessibleBy(session),
});

export class RealtimeActivityAccessPolicy extends Effect.Service<RealtimeActivityAccessPolicy>()(
  "@reintersect/backend/services/RealtimeActivityAccessPolicy",
  {
    dependencies: [PrismaService.Default],

    effect: Effect.gen(function* () {
      const db = yield* PrismaService;

      return {
        /**
         * Prisma equivalent of the canonical team/post access policy used by Zero.
         * Keep this service as the single backend home for realtime activity access.
         */
        accessiblePostIds: Effect.fn("realtimeActivityAccess.accessiblePostIds")(function* (
          postIds: readonly string[],
          session: ActivitySession,
        ) {
          if (postIds.length === 0) return new Set<string>();
          const rows = yield* db.teamMessageBoardPost
            .findMany({
              where: {
                id: { in: [...postIds] },
                ...postAccessibleBy(session),
              },
              select: { id: true },
            })
            .pipe(Effect.mapError(toDbError("Failed to validate post access")));
          return new Set(rows.map(({ id }) => id));
        }),

        /**
         * The subset of (postId, commentId) pairs the member may send thread
         * replies to: top-level comments on accessible posts. One query for
         * any number of pairs; results are keyed by comment id.
         */
        allowedCommentTyping: Effect.fn("realtimeActivityAccess.allowedCommentTyping")(function* (
          pairs: readonly CommentTypingTarget[],
          session: ActivitySession,
        ) {
          if (pairs.length === 0) return new Set<string>();
          const rows = yield* db.teamMessageBoardPostComment
            .findMany({
              where: {
                id: { in: pairs.map(({ commentId }) => commentId) },
                ...topLevelCommentAccessibleBy(session),
              },
              select: { id: true, postId: true },
            })
            .pipe(Effect.mapError(toDbError("Failed to validate comment access")));
          const postIdByCommentId = new Map(rows.map(({ id, postId }) => [id, postId]));
          return new Set(
            pairs
              .filter(({ postId, commentId }) => postIdByCommentId.get(commentId) === postId)
              .map(({ commentId }) => commentId),
          );
        }),

        /**
         * The subset of partner member ids the member may DM: active members
         * of the same org, excluding the member themselves. One query for any
         * number of partners; the session member must themselves be active.
         */
        allowedDmPartners: Effect.fn("realtimeActivityAccess.allowedDmPartners")(function* (
          partnerMemberIds: readonly string[],
          session: ActivitySession,
        ) {
          const partners = [...new Set(partnerMemberIds)].filter(
            (memberId) => memberId !== session.memberId,
          );
          if (partners.length === 0) return new Set<string>();

          const members = yield* db.member
            .findMany({
              where: {
                OR: [activeSessionMemberWhere(session), activeOrgMemberWhere(partners, session)],
              },
              select: { id: true },
            })
            .pipe(Effect.mapError(toDbError("Failed to validate DM partner")));
          const activeIds = new Set(members.map(({ id }) => id));
          if (!activeIds.has(session.memberId)) return new Set<string>();
          return new Set(partners.filter((memberId) => activeIds.has(memberId)));
        }),

        sessionMemberPresence: Effect.fn("realtimeActivityAccess.sessionMemberPresence")(function* (
          session: ActivitySession,
        ) {
          const member = yield* db.member
            .findFirst({
              where: activeSessionMemberWhere(session),
              select: memberPresenceSelect,
            })
            .pipe(Effect.mapError(toDbError("Failed to validate active member")));

          return Option.map(Option.fromNullable(member), memberPresence);
        }),

        allowedCircles: Effect.fn("realtimeActivityAccess.allowedCircles")(function* (
          teamIds: readonly string[],
          session: ActivitySession,
        ) {
          const ids = [...new Set(teamIds)];
          if (ids.length === 0) return new Set<string>();

          const rows = yield* db.team
            .findMany({
              where: { id: { in: ids }, ...teamAccessibleBy(session) },
              select: { id: true },
            })
            .pipe(Effect.mapError(toDbError("Failed to validate circle access")));
          return new Set(rows.map(({ id }) => id));
        }),

        allowedAgentConversations: Effect.fn("realtimeActivityAccess.allowedAgentConversations")(
          function* (conversationIds: readonly string[], session: ActivitySession) {
            const ids = [...new Set(conversationIds)];
            if (ids.length === 0) return new Set<string>();

            const rows = yield* db.memberAgentConversation
              .findMany({
                where: {
                  id: { in: ids },
                  ...agentConversationAccessibleBy(session),
                },
                select: { id: true },
              })
              .pipe(Effect.mapError(toDbError("Failed to validate agent conversation access")));
            return new Set(rows.map(({ id }) => id));
          },
        ),
      };
    }),
  },
) {}
