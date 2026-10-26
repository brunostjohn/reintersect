import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccess,
  hasAccessToTeam,
  hasActiveTeamMemberBySession,
  isConnectedTeam,
  PaginationDir,
  paginate,
  peerForTeam,
} from "#helpers/index";
import { ilikeContains, SearchTermSchema } from "#helpers/search";

export const CONNECT_ROSTER_LIMIT_MAX = 1000;
export const CONNECT_ROSTER_PAGE_SIZE = 50;

const ROSTER_ORDER = ["displayName", "id"] as const;

const RosterFilterArgs = Schema.Struct({
  teamId: Schema.String,
  peerId: Schema.String,
  search: Schema.optional(SearchTermSchema),
});

type RosterFilter = typeof RosterFilterArgs.Type;

const RosterLimit = Schema.Int.pipe(Schema.between(1, CONNECT_ROSTER_LIMIT_MAX));

const RosterArgs = Schema.extend(RosterFilterArgs, Schema.Struct({ limit: RosterLimit }));

const RosterPageArgs = Schema.extend(
  RosterFilterArgs,
  Schema.Struct({
    limit: RosterLimit,
    dir: PaginationDir,
    start: Schema.NullOr(Schema.Struct({ id: Schema.String, displayName: Schema.String })),
  }),
);

const RosterMemberArgs = Schema.extend(RosterFilterArgs, Schema.Struct({ id: Schema.String }));

const ReintersectRosterPageArgs = Schema.extend(
  RosterFilterArgs,
  Schema.Struct({
    limit: RosterLimit,
    dir: PaginationDir,
    start: Schema.NullOr(
      Schema.Struct({ id: Schema.String, displayName: Schema.NullOr(Schema.String) }),
    ),
  }),
);

const reachedFromTeam =
  (ctx: SessionCtx, teamId: string) =>
  <TReturn, TPinned extends string = never>(
    connection: Query<"teamConnection", LiveSchema, TReturn, TPinned>,
  ) =>
    connection.whereExists("peers", (own) =>
      peerForTeam(teamId)(own)
        .where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
    );

const channelRoster = (ctx: SessionCtx, { teamId, peerId, search }: RosterFilter) => {
  const members = builder.connectChannelMember
    .where("peerId", "=", peerId)
    .where("state", "=", "present")
    .where("forgottenAt", "IS", null)
    .whereExists("peer", (peer) =>
      peer
        .where("id", "=", peerId)
        .where(({ or, cmp }) =>
          or(
            cmp("status", "IN", CONNECT_RECEIVING_PEER_STATUSES),
            cmp("rosterFrozenAt", "IS NOT", null),
          ),
        )
        .whereExists("connection", reachedFromTeam(ctx, teamId)),
    );

  return search === undefined
    ? members
    : members.where("displayName", "ILIKE", ilikeContains(search));
};

const rosterMembers = (ctx: SessionCtx, filter: RosterFilter) =>
  channelRoster(ctx, filter).where("isBot", "=", false);

const chatUserGroups = (ctx: SessionCtx, { teamId, peerId, search }: RosterFilter) => {
  const groups = builder.connectChatUserGroup
    .where("peerId", "=", peerId)
    .whereExists("peer", (peer) =>
      peer
        .where("id", "=", peerId)
        .where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES)
        .whereExists("connection", reachedFromTeam(ctx, teamId)),
    );

  return search === undefined
    ? groups
    : groups.where(({ or, cmp }) =>
        or(
          cmp("handle", "ILIKE", ilikeContains(search)),
          cmp("displayName", "ILIKE", ilikeContains(search)),
        ),
      );
};

interface ReintersectRosterFilter {
  readonly teamId: string;
  readonly peerId?: string;
  readonly search?: string;
}

const reintersectRosterMembers = (
  ctx: SessionCtx,
  { teamId, peerId, search }: ReintersectRosterFilter,
) => {
  const actors = builder.actor.where("kind", "=", "member").whereExists("member", (member) =>
    member.where("deactivated", "=", false).whereExists("teamMember", (membership) =>
      membership
        .where("disabled", "=", false)
        .where("joinedAt", "IS NOT", null)
        .whereExists("team", (team) =>
          team.whereExists("connectPeer", (peer) => {
            const connected = peer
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
              );

            return peerId === undefined ? connected : connected.where("id", "=", peerId);
          }),
        ),
    ),
  );

  return search === undefined
    ? actors
    : actors.where("displayName", "ILIKE", ilikeContains(search));
};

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
  reintersectRoster: defineQuery(RosterArgs, ({ args: { limit, ...filter }, ctx }) =>
    reintersectRosterMembers(ctx, filter).orderBy("displayName", "asc").limit(limit),
  ),
  reintersectParticipants: defineQuery(
    Schema.Struct({ teamId: Schema.String, limit: RosterLimit }),
    ({ args: { limit, ...filter }, ctx }) =>
      reintersectRosterMembers(ctx, filter).orderBy("displayName", "asc").limit(limit),
  ),
  reintersectRosterPage: defineQuery(
    ReintersectRosterPageArgs,
    ({ args: { limit, dir, start, ...filter }, ctx }) => {
      const page = paginate(reintersectRosterMembers(ctx, filter), {
        limit,
        dir,
        start: null,
        orderBy: ROSTER_ORDER,
      });

      return start === null ? page : page.start(start, { inclusive: false });
    },
  ),
  reintersectRosterMember: defineQuery(RosterMemberArgs, ({ args: { id, ...filter }, ctx }) =>
    reintersectRosterMembers(ctx, filter).where("id", "=", id).one(),
  ),
  roster: defineQuery(RosterArgs, ({ args: { limit, ...filter }, ctx }) =>
    rosterMembers(ctx, filter).orderBy("displayName", "asc").limit(limit),
  ),
  rosterPage: defineQuery(RosterPageArgs, ({ args: { limit, dir, start, ...filter }, ctx }) =>
    paginate(rosterMembers(ctx, filter), { limit, dir, start, orderBy: ROSTER_ORDER }),
  ),
  rosterMember: defineQuery(RosterMemberArgs, ({ args: { id, ...filter }, ctx }) =>
    rosterMembers(ctx, filter).where("id", "=", id).one(),
  ),
  mentionRoster: defineQuery(RosterArgs, ({ args: { limit, ...filter }, ctx }) =>
    channelRoster(ctx, filter).orderBy("displayName", "asc").limit(limit),
  ),
  userGroups: defineQuery(RosterArgs, ({ args: { limit, ...filter }, ctx }) =>
    chatUserGroups(ctx, filter).orderBy("handle", "asc").limit(limit),
  ),
};

export type ConnectRosterPageRow = QueryResultType<typeof connectQueries.rosterPage>[number];

export type ReintersectRosterPageRow = QueryResultType<
  typeof connectQueries.reintersectRosterPage
>[number];
