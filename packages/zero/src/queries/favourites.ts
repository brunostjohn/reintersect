import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleAgentConversation,
  hasAccess,
  isActive,
  isMember,
  withConversationRelated,
  withReadState,
  withTeamHead,
} from "#helpers/index";

export const favouriteQueries = {
  mine: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.memberFavourite
      .where("ownerId", "=", ctx.memberId)
      .whereExists("owner", isMember(ctx), { scalar: true })
      .where(({ exists, or }) =>
        or(
          exists("team", hasAccess(ctx), { flip: false }),
          exists(
            "person",
            (person) =>
              isActive(person)
                .where("organizationId", "=", ctx.orgId)
                .where("id", "!=", ctx.memberId),
            { flip: false },
          ),
          exists(
            "memberAgentConversation",
            (conversation) =>
              accessibleAgentConversation(ctx)(conversation).where("parentId", "IS", null),
            { flip: false },
          ),
        ),
      )
      .related("team", (team) =>
        withTeamHead(team)
          .related("messageBoardActivity", (activity) =>
            activity.where("actorId", "!=", ctx.memberId).orderBy("id", "desc").one(),
          )
          .related("teamMembers", (membership) =>
            withReadState(
              membership.where("memberId", "=", ctx.memberId).where("disabled", "=", false),
            ).one(),
          ),
      )
      .related("person", (person) =>
        person
          .related("user")
          .related("fromConversations", (conversation) =>
            conversation.where("toMemberId", "=", ctx.memberId).one(),
          ),
      )
      .related("memberAgentConversation", withConversationRelated(ctx))
      .orderBy("position", "asc")
      .orderBy("id", "asc"),
  ),
};

export type MyFavouritesResult = QueryResultType<typeof favouriteQueries.mine>;
export type FavouriteRow = MyFavouritesResult[number];
