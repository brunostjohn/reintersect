import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversation, hasAccess, isActive, isMember } from "#helpers/index";

export const favouriteQueries = {
  mine: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.memberFavourite
      .where("ownerId", "=", ctx.memberId)
      .whereExists("owner", isMember(ctx), { scalar: true })
      .where(({ exists, or }) =>
        or(
          exists("team", hasAccess(ctx)),
          exists("person", (person) =>
            isActive(person)
              .where("organizationId", "=", ctx.orgId)
              .where("id", "!=", ctx.memberId),
          ),
          exists("memberAgentConversation", (conversation) =>
            accessibleAgentConversation(ctx)(conversation).where("parentId", "IS", null),
          ),
        ),
      )
      .related("team", (team) =>
        team
          .related("messageBoardActivity", (activity) =>
            activity.where("actorMemberId", "!=", ctx.memberId).orderBy("id", "desc").one(),
          )
          .related("teamMembers", (membership) =>
            membership.where("memberId", "=", ctx.memberId).where("disabled", "=", false).one(),
          ),
      )
      .related("person", (person) =>
        person
          .related("user")
          .related("fromConversations", (conversation) =>
            conversation.where("toMemberId", "=", ctx.memberId).one(),
          ),
      )
      .related("memberAgentConversation", (conversation) =>
        conversation
          .related("readStates", (read) => read.where("memberId", "=", ctx.memberId).one())
          .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
          .related("member", (member) => member.related("user"))
          .related("sharedWithMembers", (share) =>
            share.related("member", (member) => member.related("user")),
          )
          .related("sharedWithCircles", (share) => share.related("team")),
      )
      .orderBy("position", "asc")
      .orderBy("id", "asc"),
  ),
};

export type MyFavouritesResult = QueryResultType<typeof favouriteQueries.mine>;
export type FavouriteRow = MyFavouritesResult[number];
