import type { ConnectSeedContext, SlackPeers } from "./types";
import {
  createConnection,
  createConnectRows,
  createExternalCircle,
  createSlackInstallation,
  earlier,
  fromSlack,
  hostPeer,
  INVITE_TTL_DAYS,
  later,
  slackMirrorObject,
  slackTs,
  toSlack,
} from "./connectStatesKit";
import { writeCircleTimeline } from "./connectStatesTimeline";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "./ids";

const GLOBEX_PEERS = {
  hostPeerId: "seedcx-peer-globex-host",
  slackPeerId: "seedcx-peer-globex-slack",
} satisfies SlackPeers;

const GLOBEX_HANK_ACTOR_ID = "seedcx-actor-globex-hank";

const GLOBEX_KICKOFF_ID = "seedcx-globex-kickoff";

const GLOBEX_DATES_ID = "seedcx-globex-dates";

export const seedStarkIndustries = async ({ tx, now }: ConnectSeedContext) => {
  const teamId = "seedcx-team-stark";

  await createExternalCircle(tx, {
    id: teamId,
    orgId: REINTERSECT_ORG_ID,
    name: "Stark Industries",
    slug: "stark-industries",
    emoji: "🦾",
    visibility: "private",
    createdAt: earlier(now, { days: 1 }),
    members: [
      { memberId: BRUNO_MEMBER_ID, role: "owner" },
      { memberId: AUSTIN_MEMBER_ID, role: "member" },
    ],
  });
  await writeCircleTimeline(tx, {
    teamId,
    posts: [
      {
        id: "seedcx-stark-brief",
        authorId: BRUNO_MEMBER_ID,
        title: "Getting ready to work with Stark Industries",
        body: [
          "This circle is set up for the Stark Industries suit telemetry project.",
          "Nobody has invited their team yet, so everything here stays with us for now.",
        ],
        createdAt: earlier(now, { hours: 20 }),
      },
    ],
  });

  return {
    title: "External circle, never connected",
    name: "Stark Industries",
    slug: "stark-industries",
  };
};

export const seedNorthwind = async ({ tx, now }: ConnectSeedContext) => {
  const teamId = "seedcx-team-northwind";
  const connectionId = "seedcx-conn-northwind";
  const hostPeerId = "seedcx-peer-northwind-host";
  const linkNonce = "seedcx-nonce-northwind";
  const connectedAt = earlier(now, { hours: 2 });
  const invites = [
    {
      token: "seedcx-invite-northwind",
      createdAt: connectedAt,
      expiresAt: later(connectedAt, { days: INVITE_TTL_DAYS }),
    },
  ];

  await createExternalCircle(tx, {
    id: teamId,
    orgId: REINTERSECT_ORG_ID,
    name: "Northwind",
    slug: "northwind",
    emoji: "🧭",
    visibility: "private",
    createdAt: earlier(now, { days: 2 }),
    members: [{ memberId: BRUNO_MEMBER_ID, role: "owner" }],
  });
  await createConnection(tx, {
    id: connectionId,
    status: "pending",
    createdAt: connectedAt,
    hostPeerId,
    linkNonce,
    invites,
    peers: [hostPeer({ id: hostPeerId, teamId, joinedAt: connectedAt })],
  });
  await writeCircleTimeline(tx, {
    teamId,
    posts: [
      {
        id: "seedcx-northwind-scope",
        authorId: BRUNO_MEMBER_ID,
        title: "What we plan to share with Northwind",
        body: [
          "Once Northwind accepts the invite, this circle carries the weekly delivery notes and the open questions for their ops team.",
          "Anything commercial stays in our own circles.",
        ],
        createdAt: earlier(now, { days: 1 }),
      },
    ],
  });

  return {
    title: "Pending, invite not accepted yet",
    name: "Northwind",
    slug: "northwind",
    connection: { connectionId, linkNonce, invites },
  };
};

export const seedGlobex = async ({ tx, now }: ConnectSeedContext) => {
  const teamId = "seedcx-team-globex";
  const connectionId = "seedcx-conn-globex";
  const installationId = "seedcx-slack-globex";
  const linkNonce = "seedcx-nonce-globex";
  const connectedAt = earlier(now, { days: 40 });
  const joinedAt = earlier(now, { days: 38 });
  const uninstalledAt = earlier(now, { days: 10 });
  const kickoffAt = earlier(now, { days: 30 });
  const hankAt = later(kickoffAt, { hours: 2 });
  const datesAt = earlier(now, { days: 2 });
  const datesReplyAt = earlier(now, { days: 1 });
  const kickoffTs = slackTs(later(kickoffAt, { seconds: 2 }), 41);
  const hankTs = slackTs(hankAt, 42);
  const invites = [
    {
      token: "seedcx-invite-globex",
      createdAt: connectedAt,
      expiresAt: later(connectedAt, { days: INVITE_TTL_DAYS }),
      consumedAt: joinedAt,
      consumedByPeerId: GLOBEX_PEERS.slackPeerId,
    },
    {
      token: "seedcx-invite-globex-unused",
      createdAt: earlier(now, { days: 20 }),
      expiresAt: later(earlier(now, { days: 20 }), { days: INVITE_TTL_DAYS }),
    },
  ];

  await createExternalCircle(tx, {
    id: teamId,
    orgId: REINTERSECT_ORG_ID,
    name: "Globex",
    slug: "globex",
    emoji: "🌐",
    visibility: "private",
    createdAt: earlier(now, { days: 45 }),
    members: [
      { memberId: BRUNO_MEMBER_ID, role: "owner" },
      { memberId: AUSTIN_MEMBER_ID, role: "member" },
    ],
  });
  await createSlackInstallation(tx, {
    id: installationId,
    slackTeamId: "T0SEEDGLBX",
    slackTeamName: "Globex",
    slackTeamDomain: "globex",
    installedBySlackUserId: "U06HANKSCRP",
    createdAt: joinedAt,
    revokedAt: uninstalledAt,
    lastEventAt: uninstalledAt,
  });
  await createConnection(tx, {
    id: connectionId,
    status: "active",
    createdAt: connectedAt,
    hostPeerId: GLOBEX_PEERS.hostPeerId,
    linkNonce,
    invites,
    peers: [
      hostPeer({ id: GLOBEX_PEERS.hostPeerId, teamId, joinedAt: connectedAt }),
      {
        id: GLOBEX_PEERS.slackPeerId,
        kind: "slack",
        role: "peer",
        status: "paused",
        statusReason: "app_uninstalled",
        pausedUntil: later(uninstalledAt, { days: 30 }),
        displayName: "Globex",
        chatInstallationId: installationId,
        chatChannelId: "C0SEEDGLOBEX",
        chatChannelName: "shared-globex",
        chatChannelKind: "text",
        chatNoticeMessageId: slackTs(later(joinedAt, { seconds: 5 }), 2),
        backfill: "none",
        joinedAt,
        createdAt: joinedAt,
        updatedAt: uninstalledAt,
      },
    ],
  });
  await tx.actor.create({
    data: {
      id: GLOBEX_HANK_ACTOR_ID,
      kind: "external",
      sourcePeerId: GLOBEX_PEERS.slackPeerId,
      externalUserId: "U06HANKSCRP",
      displayName: "Hank Scorpio",
      externalWorkspaceName: "Globex",
      profileRefreshedAt: hankAt,
      createdAt: hankAt,
    },
  });
  await writeCircleTimeline(tx, {
    teamId,
    posts: [
      {
        id: GLOBEX_KICKOFF_ID,
        authorId: BRUNO_MEMBER_ID,
        title: "Kickoff notes for the Globex pilot",
        body: [
          "Thanks for a great kickoff. The pilot covers the two support teams in Cypress Creek.",
          "We'll post weekly check-ins here, and anyone on your side can reply straight from Slack.",
        ],
        createdAt: kickoffAt,
      },
      {
        id: GLOBEX_DATES_ID,
        authorId: BRUNO_MEMBER_ID,
        title: "Revised rollout dates",
        body: [
          "We're moving the pilot start to the 21st so your IT team has time to reinstall the Slack app.",
          "Nothing else changes on our side.",
        ],
        createdAt: datesAt,
      },
    ],
    replies: [
      {
        id: `${GLOBEX_KICKOFF_ID}-hank`,
        postId: GLOBEX_KICKOFF_ID,
        authorId: GLOBEX_HANK_ACTOR_ID,
        text: "Thanks, the team is ready. We'll share our test accounts tomorrow.",
        createdAt: hankAt,
      },
      {
        id: `${GLOBEX_DATES_ID}-austin`,
        postId: GLOBEX_DATES_ID,
        authorId: AUSTIN_MEMBER_ID,
        text: "I'll hold the onboarding slots on the 21st and 22nd.",
        createdAt: datesReplyAt,
      },
    ],
  });
  await createConnectRows(tx, {
    connectionId,
    objects: [
      slackMirrorObject({
        peers: GLOBEX_PEERS,
        key: "globex-kickoff",
        kind: "post",
        hostRowId: GLOBEX_KICKOFF_ID,
        ts: kickoffTs,
        createdAt: kickoffAt,
      }),
      slackMirrorObject({
        peers: GLOBEX_PEERS,
        key: "globex-kickoff-hank",
        kind: "reply",
        slackOrigin: true,
        hostRowId: `${GLOBEX_KICKOFF_ID}-hank`,
        ts: hankTs,
        anchorTs: kickoffTs,
        rootKey: "globex-kickoff",
        createdAt: hankAt,
      }),
    ],
    deliveries: [
      toSlack(GLOBEX_PEERS, {
        objectKind: "post",
        op: "insert",
        sourceRowId: GLOBEX_KICKOFF_ID,
        sourceRootId: GLOBEX_KICKOFF_ID,
        createdAt: kickoffAt,
      }),
      fromSlack(GLOBEX_PEERS, {
        objectKind: "reply",
        op: "insert",
        sourceRowId: hankTs,
        sourceRootId: kickoffTs,
        externalEventId: "Ev0SEEDCX041",
        createdAt: hankAt,
      }),
      toSlack(GLOBEX_PEERS, {
        objectKind: "post",
        op: "insert",
        sourceRowId: GLOBEX_DATES_ID,
        sourceRootId: GLOBEX_DATES_ID,
        createdAt: datesAt,
        state: "pending",
      }),
      toSlack(GLOBEX_PEERS, {
        objectKind: "reply",
        op: "insert",
        sourceRowId: `${GLOBEX_DATES_ID}-austin`,
        sourceRootId: GLOBEX_DATES_ID,
        createdAt: datesReplyAt,
        state: "pending",
      }),
    ],
  });

  return {
    title: "Slack peer paused, app uninstalled",
    name: "Globex",
    slug: "globex",
    connection: { connectionId, linkNonce, invites },
  };
};
