import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccessToTeam,
  isActive,
  isActiveMemberByUserId,
  visibleComment,
  visibleDirectMessage,
  withActorIdentity,
} from "#helpers/index";

export const STAGED_MESSAGES_LIMIT = 50;

export const circleStagedMessageQueries = {
  stagedMessages: defineQuery(
    Schema.Struct({ teamId: Schema.String, postId: Schema.optional(Schema.String) }),
    ({ args: { teamId, postId }, ctx }) => {
      const staged = builder.teamMessageBoardPostComment
        .where("teamId", "=", teamId)
        .where("authorId", "=", ctx.memberId)
        .where("uploadStaged", "=", true)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });
      const placed = postId === undefined ? staged : staged.where("postId", "=", postId);

      return placed
        .related("author", withActorIdentity)
        .related("replyToMessage", (reply) =>
          visibleComment(ctx)(reply)
            .where("teamId", "=", teamId)
            .related("author", withActorIdentity),
        )
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc")
        .limit(STAGED_MESSAGES_LIMIT);
    },
  ),
};

export const directStagedMessageQueries = {
  stagedMessages: defineQuery(
    Schema.Struct({ personId: Schema.String }),
    ({ args: { personId }, ctx }) =>
      builder.memberChatMessage
        .where("fromMemberId", "=", ctx.memberId)
        .where("toMemberId", "=", personId)
        .where("uploadStaged", "=", true)
        .whereExists("fromMember", isActiveMemberByUserId(ctx), { scalar: true })
        .whereExists("toMember", (member) => isActive(member.where("id", "=", personId)), {
          scalar: true,
        })
        .related("fromMember", (member) => member.related("user"))
        .related("replyToMessage", (reply) =>
          visibleDirectMessage(ctx)(reply)
            .where(({ and, cmp, or }) =>
              or(
                and(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", personId)),
                and(cmp("fromMemberId", "=", personId), cmp("toMemberId", "=", ctx.memberId)),
              ),
            )
            .related("fromMember", (member) => member.related("user")),
        )
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc")
        .limit(STAGED_MESSAGES_LIMIT),
  ),
};

export type CircleStagedMessageRow = QueryResultType<
  typeof circleStagedMessageQueries.stagedMessages
>[number];
export type DirectStagedMessageRow = QueryResultType<
  typeof directStagedMessageQueries.stagedMessages
>[number];
