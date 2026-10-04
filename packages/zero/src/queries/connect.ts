import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, hasAccessToTeam, isConnectedTeam, peerForTeam } from "#helpers/index";

export const connectQueries = {
  forCircle: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    peerForTeam(teamId)(builder.teamConnectionPeer)
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
      .related("connection", (connection) =>
        connection.related("peers", (peer) => peer.orderBy("createdAt", "asc")).one(),
      )
      .related("convertedFromPeer", (peer) => peer.one())
      .one(),
  ),
  externalPerson: defineQuery(
    Schema.Struct({ actorId: Schema.String }),
    ({ args: { actorId }, ctx }) =>
      builder.actor
        .where("id", "=", actorId)
        .where("kind", "=", "external")
        .whereExists("sourcePeer", (peer) =>
          peer.whereExists("connection", (connection) =>
            connection.whereExists("peers", (sibling) =>
              sibling.whereExists("team", hasAccess(ctx)),
            ),
          ),
        )
        .related("sourcePeer")
        .one(),
  ),
  mine: defineQuery(Schema.Undefined, ({ ctx }) =>
    isConnectedTeam(hasAccess(ctx)(builder.team))
      .orderBy("createdAt", "asc")
      .related("connectPeer", (peer) =>
        peer
          .related("connection", (connection) =>
            connection.related("peers", (sibling) => sibling.orderBy("createdAt", "asc")).one(),
          )
          .one(),
      ),
  ),
};
