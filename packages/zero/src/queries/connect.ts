import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccess,
  hasAccessToTeam,
  hasActiveTeamMemberBySession,
  isConnectedTeam,
  peerForTeam,
} from "#helpers/index";
import { ilikeContains, SearchTermSchema } from "#helpers/search";

export const CONNECT_ROSTER_LIMIT_MAX = 1000;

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
  reintersectRoster: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      peerId: Schema.String,
      search: Schema.optional(SearchTermSchema),
      limit: Schema.Int.pipe(Schema.between(1, CONNECT_ROSTER_LIMIT_MAX)),
    }),
    ({ args: { teamId, peerId, search, limit }, ctx }) => {
      const actors = builder.actor.where("kind", "=", "member").whereExists("member", (member) =>
        member.where("deactivated", "=", false).whereExists("teamMember", (membership) =>
          membership.where("disabled", "=", false).whereExists("team", (team) =>
            team.whereExists("connectPeer", (peer) =>
              peer
                .where("id", "=", peerId)
                .where("kind", "=", "reintersect")
                .where("teamId", "!=", teamId)
                .where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES)
                .whereExists("connection", (connection) =>
                  connection
                    .where("status", "IN", ["active", "paused"])
                    .whereExists("peers", (own) =>
                      peerForTeam(teamId)(own)
                        .where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES)
                        .whereExists("team", hasActiveTeamMemberBySession(ctx)),
                    ),
                ),
            ),
          ),
        ),
      );
      const matching =
        search === undefined ? actors : actors.where("displayName", "ILIKE", ilikeContains(search));

      return matching.orderBy("displayName", "asc").limit(limit);
    },
  ),
  roster: defineQuery(
    Schema.Struct({
      teamId: Schema.String,
      peerId: Schema.String,
      search: Schema.optional(SearchTermSchema),
      limit: Schema.Int.pipe(Schema.between(1, CONNECT_ROSTER_LIMIT_MAX)),
    }),
    ({ args: { teamId, peerId, search, limit }, ctx }) => {
      const members = builder.connectChannelMember
        .where("peerId", "=", peerId)
        .where("state", "=", "present")
        .where("isBot", "=", false)
        .where("forgottenAt", "IS", null)
        .whereExists(
          "peer",
          (peer) =>
            peer
              .where("id", "=", peerId)
              .where(({ or, cmp }) =>
                or(
                  cmp("status", "IN", CONNECT_RECEIVING_PEER_STATUSES),
                  cmp("rosterFrozenAt", "IS NOT", null),
                ),
              )
              .whereExists(
                "connection",
                (connection) =>
                  connection.whereExists(
                    "peers",
                    (own) =>
                      peerForTeam(teamId)(own)
                        .where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES)
                        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
                    { scalar: true },
                  ),
                { scalar: true },
              ),
          { scalar: true },
        );
      const matching =
        search === undefined
          ? members
          : members.where("displayName", "ILIKE", ilikeContains(search));

      return matching.orderBy("displayName", "asc").limit(limit);
    },
  ),
};
