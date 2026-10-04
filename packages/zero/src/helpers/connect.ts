import type { LiveSchema, Query } from "@reintersect/database/zero";
import {
  CONNECT_ENDED_PEER_STATUSES,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";

type BuilderSchema = LiveSchema;

export const peerForTeam =
  (teamId: string) =>
  <T extends Query<"teamConnectionPeer", BuilderSchema>>(q: T) =>
    q.where("teamId", "=", teamId);

const isLivePeer = <T extends Query<"teamConnectionPeer", BuilderSchema>>(q: T) =>
  q.where("status", "IN", CONNECT_RECEIVING_PEER_STATUSES);

const isEndedHost = <T extends Query<"teamConnectionPeer", BuilderSchema>>(q: T) =>
  q.where("role", "=", "host").where("status", "IN", CONNECT_ENDED_PEER_STATUSES);

export const isConnectedTeam = <T extends Query<"team", BuilderSchema>>(q: T) =>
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
  <T extends Query<"teamConnectionPeer", BuilderSchema>>(q: T) =>
    peerForTeam(teamId)(q)
      .where("role", "=", "peer")
      .where(({ or, cmp, exists }) =>
        or(
          cmp("status", "IN", CONNECT_ENDED_PEER_STATUSES),
          exists("connection", (connection) => connection.whereExists("peers", isEndedHost)),
        ),
      );
