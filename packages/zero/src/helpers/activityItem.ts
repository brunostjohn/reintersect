import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { inAccessibleTeam } from "./post";
import { hasAccess, withConnectionPeers } from "./team";

export const withActivityItemContext =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"activityItem", LiveSchema, TReturn>) =>
    q
      .related("reasonActor", (actor) => actor.related("user").one())
      .related("circle", (circle) => withConnectionPeers(hasAccess(ctx)(circle)))
      .related("card", (card) => card.whereExists("team", hasAccess(ctx)).related("circleStatus"))
      .related("message", (message) =>
        message
          .where("internal", "=", false)
          .where(({ exists, or }) =>
            or(exists("post", inAccessibleTeam(ctx)), exists("team", hasAccess(ctx))),
          )
          .related("team", (team) => withConnectionPeers(hasAccess(ctx)(team)))
          .related("post", (post) =>
            post
              .related("team", (team) => withConnectionPeers(hasAccess(ctx)(team)))
              .related("card", (card) => card.related("circleStatus")),
          ),
      );
