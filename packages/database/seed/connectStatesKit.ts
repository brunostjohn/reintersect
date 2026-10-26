import type { Prisma } from "@reintersect/database/generatedClient";
import type {
  ConnectRows,
  HostPeerOptions,
  SeedCircle,
  SeedConnection,
  SeedDelivery,
  SeedOffset,
  SeedSlackInstallation,
  SlackDelivery,
  SlackMirror,
  SlackPeers,
} from "./types";
import { Array, Order } from "effect";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "./ids";

export const SEED_PREFIX = "seedcx-";

export const INVITE_TTL_DAYS = 14;

export const HOST_WORKSPACE_NAME = "Reintersect";

export const PEER_WORKSPACE_NAME = "Sandbox";

const SLACK_CONNECT_APP_ID = "A0SEEDCXAPP";

const SLACK_CONNECT_BOT_USER_ID = "U0SEEDCXBOT";

const SLACK_CONNECT_BOT_SCOPES = [
  "channels:history",
  "groups:history",
  "channels:read",
  "groups:read",
  "channels:join",
  "chat:write",
  "chat:write.customize",
  "users:read",
  "users:read.email",
  "usergroups:read",
  "files:read",
  "reactions:read",
  "reactions:write",
  "pins:write",
  "team:read",
  "commands",
];

const FAKE_BOT_TOKEN_ENVELOPE = "seedcx-fake-envelope-not-a-slack-token";

const DELIVERY_LATENCY = { seconds: 3 };

const offsetMs = ({ days = 0, hours = 0, minutes = 0, seconds = 0 }: SeedOffset) =>
  (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;

export const later = (from: Date, offset: SeedOffset) =>
  new Date(from.getTime() + offsetMs(offset));

export const earlier = (from: Date, offset: SeedOffset) =>
  new Date(from.getTime() - offsetMs(offset));

export const slackTs = (at: Date, sequence: number) =>
  `${Math.floor(at.getTime() / 1000)}.${String(sequence).padStart(6, "0")}`;

export const objectIdFor = (key: string) => `${SEED_PREFIX}obj-${key}`;

export const hostPeer = ({ id, teamId, joinedAt, backfill = "days30" }: HostPeerOptions) =>
  ({
    id,
    kind: "reintersect",
    role: "host",
    status: "active",
    teamId,
    organizationId: REINTERSECT_ORG_ID,
    displayName: HOST_WORKSPACE_NAME,
    backfill,
    joinedAt,
    createdAt: joinedAt,
    updatedAt: joinedAt,
  }) satisfies Prisma.TeamConnectionPeerCreateManyConnectionInput;

export const toSlack = ({ hostPeerId, slackPeerId }: SlackPeers, delivery: SlackDelivery) => ({
  ...delivery,
  sourcePeerId: hostPeerId,
  targetPeerId: slackPeerId,
});

export const fromSlack = ({ hostPeerId, slackPeerId }: SlackPeers, delivery: SlackDelivery) => ({
  ...delivery,
  sourcePeerId: slackPeerId,
  targetPeerId: hostPeerId,
});

export const slackMirrorObject = ({
  peers,
  key,
  kind,
  slackOrigin = false,
  hostRowId,
  ts,
  anchorTs,
  createdAt,
  rootKey,
  parentKey,
  burstState,
}: SlackMirror) => ({
  id: objectIdFor(key),
  kind,
  originPeerId: slackOrigin ? peers.slackPeerId : peers.hostPeerId,
  originRowId: slackOrigin && ts !== undefined ? ts : hostRowId,
  rootObjectId: rootKey === undefined ? undefined : objectIdFor(rootKey),
  parentObjectId: rootKey === undefined ? undefined : objectIdFor(parentKey ?? rootKey),
  createdAt,
  replicas: [
    {
      peerId: peers.hostPeerId,
      postId: kind === "post" ? hostRowId : undefined,
      commentId: kind === "reply" ? hostRowId : undefined,
    },
    { peerId: peers.slackPeerId, slackTs: ts, slackAnchorTs: anchorTs ?? ts, burstState },
  ],
});

export const createExternalCircle = (
  tx: Prisma.TransactionClient,
  { members, ...team }: SeedCircle,
) =>
  tx.team.create({
    data: {
      ...team,
      external: true,
      head: { create: { createdAt: team.createdAt } },
      teamMembers: {
        createMany: {
          data: Array.map(members, (member) => ({ ...member, createdAt: team.createdAt })),
        },
      },
    },
  });

export const createConnection = (
  tx: Prisma.TransactionClient,
  { peers, invites, linkNonce, ...connection }: SeedConnection,
) =>
  tx.teamConnection.create({
    data: {
      ...connection,
      createdByMemberId: BRUNO_MEMBER_ID,
      updatedAt: connection.revokedAt ?? connection.createdAt,
      secret: { create: { linkNonce, rotatedAt: connection.createdAt } },
      peers: { createMany: { data: [...peers] } },
      invites: {
        createMany: {
          data: Array.map(invites, ({ token, ...invite }) => ({
            ...invite,
            id: token,
            createdByMemberId: BRUNO_MEMBER_ID,
          })),
        },
      },
    },
  });

export const createSlackInstallation = async (
  tx: Prisma.TransactionClient,
  {
    revokedAt,
    slackTeamId,
    slackTeamName,
    slackTeamDomain,
    installedBySlackUserId,
    ...installation
  }: SeedSlackInstallation,
) => {
  await tx.connectChatInstallation.create({
    data: {
      ...installation,
      provider: "slack",
      externalWorkspaceId: slackTeamId,
      externalWorkspaceName: slackTeamName,
      externalWorkspaceDomain: slackTeamDomain,
      installedByExternalUserId: installedBySlackUserId,
      organizationId: REINTERSECT_ORG_ID,
      appId: SLACK_CONNECT_APP_ID,
      botId: SLACK_CONNECT_BOT_USER_ID,
      botUserId: SLACK_CONNECT_BOT_USER_ID,
      scopes: SLACK_CONNECT_BOT_SCOPES,
      status: revokedAt === undefined ? "active" : "revoked",
      revokedAt,
      updatedAt: revokedAt ?? installation.lastEventAt,
    },
  });

  if (revokedAt !== undefined) return;

  await tx.connectChatInstallationSecret.create({
    data: {
      installationId: installation.id,
      tokenEnvelope: FAKE_BOT_TOKEN_ENVELOPE,
      rotatedAt: installation.createdAt,
    },
  });
};

const deliveryRow = (
  connectionId: string,
  { state = "delivered", attempts, finishedAt, ...delivery }: SeedDelivery,
) => ({
  ...delivery,
  connectionId,
  state,
  attempts: attempts ?? (state === "pending" || state === "cancelled" ? 0 : 1),
  finishedAt:
    state === "pending" ? null : (finishedAt ?? later(delivery.createdAt, DELIVERY_LATENCY)),
});

export const createConnectRows = async (
  tx: Prisma.TransactionClient,
  { connectionId, objects, deliveries }: ConnectRows,
) => {
  await tx.connectObject.createMany({
    data: Array.map(objects, (object) => ({
      id: object.id,
      connectionId,
      kind: object.kind,
      originPeerId: object.originPeerId,
      originRowId: object.originRowId,
      rootObjectId: object.rootObjectId,
      parentObjectId: object.parentObjectId,
      createdAt: object.createdAt,
    })),
  });
  await tx.connectReplica.createMany({
    data: Array.flatMap(objects, (object) =>
      Array.map(object.replicas, ({ slackTs: messageId, slackAnchorTs: anchorId, ...replica }) => ({
        ...replica,
        chatMessageId: messageId,
        chatAnchorId: anchorId,
        objectId: object.id,
        createdAt: object.createdAt,
        updatedAt: replica.updatedAt ?? object.createdAt,
      })),
    ),
  });
  await tx.connectDelivery.createMany({
    data: Array.map(
      Array.sort(
        deliveries,
        Order.mapInput(Order.Date, ({ createdAt }: SeedDelivery) => createdAt),
      ),
      (delivery) => deliveryRow(connectionId, delivery),
    ),
  });
};
