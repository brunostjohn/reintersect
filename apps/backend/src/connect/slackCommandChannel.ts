import type { Prisma } from "@reintersect/database/generatedClient";
import type { SlackChannelConnection } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_LIVE_PEER_STATUSES,
  CONNECT_RECEIVING_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { readOnlyUrl } from "./link";

const CHANNEL_PEER_SELECT = {
  id: true,
  connectionId: true,
  status: true,
  statusReason: true,
  pausedUntil: true,
  joinedAt: true,
  disconnectedAt: true,
  createdAt: true,
  updatedAt: true,
  slackInstallation: {
    select: { id: true, installedBySlackUserId: true, secret: { select: { tokenEnvelope: true } } },
  },
  connection: {
    select: {
      createdByMemberId: true,
      secret: { select: { linkNonce: true } },
      peers: {
        select: {
          id: true,
          role: true,
          status: true,
          displayName: true,
          team: { select: { id: true, name: true } },
          organization: { select: { id: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.TeamConnectionPeerSelect;

type ChannelPeerRow = Prisma.TeamConnectionPeerGetPayload<{ select: typeof CHANNEL_PEER_SELECT }>;

const dbFailure = () => new DbError({ message: "Failed to load the Slack channel's connection" });

const isLive = ({ status }: ChannelPeerRow) =>
  Array.contains<string>(CONNECT_LIVE_PEER_STATUSES, status);

const toChannelConnection = (row: ChannelPeerRow) =>
  Option.map(Option.fromNullable(row.slackInstallation), (installation) => {
    const host = Array.findFirst(row.connection.peers, ({ role }) => role === "host");
    const hostName = Option.match(host, { onNone: () => "", onSome: (peer) => peer.displayName });

    return {
      peerId: row.id,
      connectionId: row.connectionId,
      state: isLive(row) ? "live" : "ended",
      status: row.status,
      statusReason: Option.fromNullable(row.statusReason),
      pausedUntil: Option.fromNullable(row.pausedUntil),
      joinedAt: row.joinedAt ?? row.createdAt,
      endedAt: row.disconnectedAt ?? row.updatedAt,
      installation: {
        id: installation.id,
        installedBySlackUserId: installation.installedBySlackUserId,
        tokenEnvelope: Option.fromNullable(installation.secret?.tokenEnvelope),
      },
      workspaceName: pipe(
        Option.flatMap(host, ({ organization }) => Option.fromNullable(organization?.name)),
        Option.getOrElse(() => hostName),
      ),
      circleName: pipe(
        Option.flatMap(host, ({ team }) => Option.fromNullable(team?.name)),
        Option.getOrElse(() => hostName),
      ),
      hostOrganizationId: Option.flatMap(host, ({ organization }) =>
        Option.fromNullable(organization?.id),
      ),
      hostTeamId: Option.flatMap(host, ({ team }) => Option.fromNullable(team?.id)),
      createdByMemberId: Option.fromNullable(row.connection.createdByMemberId),
      otherWorkspaces: Array.filter(
        row.connection.peers,
        (peer) =>
          peer.id !== row.id &&
          peer.role !== "host" &&
          Array.contains<string>(CONNECT_RECEIVING_PEER_STATUSES, peer.status),
      ).length,
      readOnlyUrl: Option.map(Option.fromNullable(row.connection.secret), (secret) =>
        readOnlyUrl({ id: row.connectionId, secret }),
      ),
    } satisfies SlackChannelConnection;
  });

export interface SlackChannelRef {
  readonly teamId: string;
  readonly appId: string;
  readonly channelId: string;
}

const channelWhere = ({ teamId, appId, channelId }: SlackChannelRef) =>
  ({
    kind: "slack",
    slackChannelId: channelId,
    slackInstallation: { slackTeamId: teamId, appId },
  }) satisfies Prisma.TeamConnectionPeerWhereInput;

export const loadSlackChannelConnection = Effect.fn("connect.slack.loadChannelConnection")(
  function* (channel: SlackChannelRef) {
    const db = yield* PrismaService;

    const rows = yield* db.teamConnectionPeer
      .findMany({
        where: channelWhere(channel),
        select: CHANNEL_PEER_SELECT,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })
      .pipe(Effect.mapError(dbFailure));

    return pipe(
      Array.findFirst(rows, isLive),
      Option.orElse(() => Array.head(rows)),
      Option.flatMap(toChannelConnection),
    );
  },
);

export interface SlackChannelPeerRef extends SlackChannelRef {
  readonly peerId: string;
}

export const loadSlackChannelPeer = Effect.fn("connect.slack.loadChannelPeer")(function* ({
  peerId,
  ...channel
}: SlackChannelPeerRef) {
  const db = yield* PrismaService;

  const row = yield* db.teamConnectionPeer
    .findFirst({ where: { id: peerId, ...channelWhere(channel) }, select: CHANNEL_PEER_SELECT })
    .pipe(Effect.mapError(dbFailure));

  return Option.flatMap(Option.fromNullable(row), toChannelConnection);
});
