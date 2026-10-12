import type { LiveSchema, Query } from "@reintersect/database/zero";
import {
  CONNECT_ENDED_PEER_STATUSES,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";

type BuilderSchema = LiveSchema;

export const peerForTeam =
  (teamId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamConnectionPeer", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where("teamId", "=", teamId);

const isLivePeer = <TReturn, TPinned extends string = never>(
  q: Query<"teamConnectionPeer", BuilderSchema, TReturn, TPinned>,
) => q.where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES);

const isEndedHost = <TReturn, TPinned extends string = never>(
  q: Query<"teamConnectionPeer", BuilderSchema, TReturn, TPinned>,
) => q.where("role", "=", "host").where("status", "IN", CONNECT_ENDED_PEER_STATUSES);

export const isConnectedTeam = <TReturn, TPinned extends string = never>(
  q: Query<"team", BuilderSchema, TReturn, TPinned>,
) =>
  q.whereExists("connectPeer", (peer) =>
    peer.where("status", "!=", "invited").where(({ or, cmp, exists }) =>
      or(
        cmp("role", "=", "peer"),
        exists("connection", (connection) =>
          connection.whereExists("peers", (sibling) =>
            isLivePeer(sibling).where("role", "=", "peer"),
          ),
        ),
      ),
    ),
  );

export const isDisconnectedPeerTeam =
  (teamId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamConnectionPeer", BuilderSchema, TReturn, TPinned>,
  ) =>
    peerForTeam(teamId)(q)
      .where("role", "=", "peer")
      .where(({ or, cmp, exists }) =>
        or(
          cmp("status", "IN", CONNECT_ENDED_PEER_STATUSES),
          exists("connection", (connection) => connection.whereExists("peers", isEndedHost)),
        ),
      );
