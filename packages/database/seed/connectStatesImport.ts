import type { ConnectSeedContext } from "./types";
import {
  createConnection,
  createExternalCircle,
  earlier,
  hostPeer,
  INVITE_TTL_DAYS,
  later,
} from "./connectStatesKit";
import { writeCircleTimeline } from "./connectStatesTimeline";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "./ids";

export const seedVandelayImports = async ({ tx, now }: ConnectSeedContext) => {
  const teamId = "seedcx-team-vandelay";
  const connectionId = "seedcx-conn-vandelay";
  const hostPeerId = "seedcx-peer-vandelay-host";
  const importId = "seedcx-import-vandelay";
  const groupId = "seedcx-import-group-vandelay";
  const linkNonce = "seedcx-nonce-vandelay";
  const importStartedAt = earlier(now, { days: 1, hours: 2 });
  const confirmedAt = later(importStartedAt, { minutes: 20 });
  const importedAt = earlier(now, { days: 1 });
  const invites = [
    {
      token: "seedcx-invite-vandelay",
      createdAt: confirmedAt,
      expiresAt: later(confirmedAt, { days: INVITE_TTL_DAYS }),
    },
  ];

  await createExternalCircle(tx, {
    id: teamId,
    orgId: REINTERSECT_ORG_ID,
    name: "Vandelay imports",
    slug: "vandelay-imports",
    emoji: "🚢",
    visibility: "private",
    createdAt: confirmedAt,
    members: [{ memberId: BRUNO_MEMBER_ID, role: "owner" }],
  });
  await tx.chatImport.create({
    data: {
      id: importId,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
      wizardStep: "done",
      sourceWorkspaceId: "T0SEEDREINT",
      sourceWorkspaceName: "Reintersect",
      sourceWorkspaceDomain: "reintersect",
      windowStartAt: earlier(importStartedAt, { days: 90 }),
      windowEndAt: importStartedAt,
      circlesConfirmedAt: confirmedAt,
      peopleConfirmedAt: later(confirmedAt, { minutes: 5 }),
      optionsConfirmedAt: later(confirmedAt, { minutes: 8 }),
      snapshotStatus: "completed",
      proposalStatus: "completed",
      messagesStatus: "completed",
      extrasStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "completed",
      channelCount: 1,
      completedAt: importedAt,
      dismissedAt: importedAt,
      createdAt: importStartedAt,
      updatedAt: importedAt,
    },
  });
  await tx.chatImportGroup.create({
    data: {
      id: groupId,
      importId,
      name: "Vandelay imports",
      emoji: "🚢",
      proposedReason: "Shared channel with Vandelay Industries",
      position: 0,
      confirmed: true,
      teamId,
      promotionCompletedAt: importedAt,
      createdAt: importStartedAt,
      updatedAt: confirmedAt,
    },
  });
  await tx.chatImportChannel.create({
    data: {
      id: "seedcx-import-channel-vandelay",
      importId,
      sourceChannelId: "C0SEEDVNDLY",
      name: "ext-vandelay",
      topic: "Shared with Vandelay Industries",
      purpose: "Orders, shipping updates and the odd latex emergency",
      memberCount: 6,
      groupId,
      sharedWithTeamIds: ["T0SEEDVNDLY"],
      reconnectAfterImport: true,
      createdAt: importStartedAt,
      updatedAt: confirmedAt,
    },
  });
  await createConnection(tx, {
    id: connectionId,
    status: "pending",
    createdAt: confirmedAt,
    hostPeerId,
    linkNonce,
    invites,
    peers: [hostPeer({ id: hostPeerId, teamId, joinedAt: confirmedAt, backfill: "all" })],
  });
  await writeCircleTimeline(tx, {
    teamId,
    posts: [
      {
        id: "seedcx-vandelay-history",
        authorId: BRUNO_MEMBER_ID,
        title: "Where the Vandelay channel lives now",
        body: [
          "The ext-vandelay Slack channel came across with the import and now lives in this circle.",
          "Once Vandelay reconnects, their new messages show up here as well.",
        ],
        createdAt: importedAt,
      },
    ],
  });

  return {
    title: "Pending, reconnect banner after a Slack import",
    name: "Vandelay imports",
    slug: "vandelay-imports",
    connection: { connectionId, linkNonce, invites },
  };
};
