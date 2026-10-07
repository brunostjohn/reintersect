import type { ConnectSeedContext } from "./types";
import { Array } from "effect";
import {
  createConnection,
  createConnectRows,
  createExternalCircle,
  createSlackInstallation,
  earlier,
  hostPeer,
  INVITE_TTL_DAYS,
  later,
  slackTs,
} from "./connectStatesKit";
import {
  ROCICORP_AARON_ACTOR_ID,
  ROCICORP_AARON_SLACK_USER_ID,
  ROCICORP_CHANGELOG_ID,
  ROCICORP_CONNECTION_ID,
  ROCICORP_DECISION_ID,
  ROCICORP_EARLY_ACCESS_ID,
  ROCICORP_INSTALLATION_ID,
  ROCICORP_INVITE_TOKEN,
  ROCICORP_LINK_NONCE,
  ROCICORP_MATT_ACTOR_ID,
  ROCICORP_MATT_SLACK_USER_ID,
  ROCICORP_PEERS,
  ROCICORP_PERMISSIONS_ID,
  ROCICORP_RC_ID,
  ROCICORP_TEAM_ID,
  rocicorpClock,
  rocicorpConnectRows,
} from "./connectStatesRocicorpRows";
import { writeCircleTimeline } from "./connectStatesTimeline";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "./ids";

const CHANGELOG_BODY = [
  "Everything that changes for Rocicorp when we move to zero-cache 0.24, in one place.",
  "Schema: every table moves to the new permissions format. The old format keeps working for one more release, but we are not relying on that.",
  "Rows with a null owner are backfilled to the workspace owner before the switch. There are eleven of them in staging and none in production.",
  "Replication: the replica cache is rebuilt from scratch during the upgrade, which takes about twelve minutes on production-sized data.",
  "Clients: the dashboard ships the new client in the same deploy, so nobody runs a mixed version for longer than one refresh.",
  "Monitoring: replication lag pages after two minutes over the threshold, and the runbook for forcing a replica reset is linked from the alert.",
  "Rollback: we keep the previous replica snapshot for 48 hours and can switch back in under five minutes.",
  "Open questions for Rocicorp: whether the release candidate is safe for a Friday deploy, and whether the permissions check logs rejected rows anywhere we can read.",
];

export const seedRocicorp = async ({ tx, now }: ConnectSeedContext) => {
  const clock = rocicorpClock(now);
  const { at } = clock;
  const invites = [
    {
      token: ROCICORP_INVITE_TOKEN,
      createdAt: at.connected,
      expiresAt: later(at.connected, { days: INVITE_TTL_DAYS }),
      consumedAt: at.joined,
      consumedByPeerId: ROCICORP_PEERS.slackPeerId,
    },
  ];

  await createExternalCircle(tx, {
    id: ROCICORP_TEAM_ID,
    orgId: REINTERSECT_ORG_ID,
    name: "Rocicorp",
    slug: "rocicorp",
    emoji: "🪨",
    visibility: "public",
    createdAt: earlier(now, { days: 30 }),
    members: [
      { memberId: BRUNO_MEMBER_ID, role: "owner" },
      { memberId: AUSTIN_MEMBER_ID, role: "member" },
    ],
  });
  await createSlackInstallation(tx, {
    id: ROCICORP_INSTALLATION_ID,
    slackTeamId: "T0SEEDROCI",
    slackTeamName: "Rocicorp",
    slackTeamDomain: "rocicorp",
    installedBySlackUserId: ROCICORP_AARON_SLACK_USER_ID,
    createdAt: at.joined,
    lastEventAt: at.permMattEdited,
  });
  await createConnection(tx, {
    id: ROCICORP_CONNECTION_ID,
    status: "active",
    createdAt: at.connected,
    hostPeerId: ROCICORP_PEERS.hostPeerId,
    linkNonce: ROCICORP_LINK_NONCE,
    invites,
    peers: [
      hostPeer({ id: ROCICORP_PEERS.hostPeerId, teamId: ROCICORP_TEAM_ID, joinedAt: at.connected }),
      {
        id: ROCICORP_PEERS.slackPeerId,
        kind: "slack",
        role: "peer",
        status: "active",
        displayName: "Rocicorp",
        chatInstallationId: ROCICORP_INSTALLATION_ID,
        chatChannelId: "C0SEEDEXTREI",
        chatChannelName: "ext-reintersect",
        chatChannelKind: "text",
        chatNoticeMessageId: slackTs(later(at.joined, { seconds: 5 }), 1),
        backfill: "none",
        joinedAt: at.joined,
        createdAt: at.joined,
        updatedAt: at.permMattEdited,
      },
    ],
  });
  await tx.actor.createMany({
    data: Array.map(
      [
        {
          id: ROCICORP_AARON_ACTOR_ID,
          externalUserId: ROCICORP_AARON_SLACK_USER_ID,
          displayName: "Aaron Boodman",
        },
        {
          id: ROCICORP_MATT_ACTOR_ID,
          externalUserId: ROCICORP_MATT_SLACK_USER_ID,
          displayName: "Matt Wonlaw",
        },
      ],
      (actor) => ({
        ...actor,
        kind: "external" as const,
        sourcePeerId: ROCICORP_PEERS.slackPeerId,
        externalWorkspaceName: "Rocicorp",
        profileRefreshedAt: earlier(now, { hours: 1 }),
        createdAt: at.joined,
      }),
    ),
  });
  await writeCircleTimeline(tx, {
    teamId: ROCICORP_TEAM_ID,
    posts: [
      {
        id: ROCICORP_EARLY_ACCESS_ID,
        authorId: BRUNO_MEMBER_ID,
        title: "Should Rocicorp get early access to the connected circles API?",
        body: [
          "They asked on Tuesday's call whether they can build against the API before it's public.",
          "I'm inclined to say yes if they accept that the payload can still change.",
        ],
        createdAt: at.earlyAccess,
      },
      {
        id: ROCICORP_RC_ID,
        authorId: ROCICORP_AARON_ACTOR_ID,
        title: "Heads up: zero-cache 0.24 is cutting a release candidate tomorrow",
        body: "Heads up: zero-cache 0.24 is cutting a release candidate tomorrow.",
        createdAt: at.rc,
      },
      {
        id: ROCICORP_PERMISSIONS_ID,
        authorId: BRUNO_MEMBER_ID,
        title: "Rolling out the new permissions format this week",
        body: [
          "We're moving our schema to the new permissions format ahead of 0.24.",
          "Staging goes first on Wednesday, production on Friday if nothing breaks.",
        ],
        createdAt: at.permissions,
      },
      {
        id: ROCICORP_CHANGELOG_ID,
        authorId: BRUNO_MEMBER_ID,
        title: "Full changelog for our 0.24 upgrade",
        body: CHANGELOG_BODY,
        createdAt: at.changelog,
      },
    ],
    replies: [
      {
        id: `${ROCICORP_EARLY_ACCESS_ID}-aaron`,
        postId: ROCICORP_EARLY_ACCESS_ID,
        authorId: ROCICORP_AARON_ACTOR_ID,
        text: "Yes please. We'd use it to mirror our design partner channel.",
        createdAt: at.earlyAaron,
      },
      {
        id: `${ROCICORP_EARLY_ACCESS_ID}-austin`,
        postId: ROCICORP_EARLY_ACCESS_ID,
        authorId: AUSTIN_MEMBER_ID,
        text: "I'm for it as long as they're fine with the payload changing before general availability.",
        createdAt: at.earlyAustin,
      },
      {
        id: `${ROCICORP_EARLY_ACCESS_ID}-aaron-rc`,
        postId: ROCICORP_EARLY_ACCESS_ID,
        authorId: ROCICORP_AARON_ACTOR_ID,
        text: "Totally fine, we live on release candidates anyway.",
        createdAt: at.earlyAaronRc,
      },
      {
        id: `${ROCICORP_RC_ID}-2`,
        postId: ROCICORP_RC_ID,
        authorId: ROCICORP_AARON_ACTOR_ID,
        text: "The big change for you is the new permissions format. The old one keeps working for one more release.",
        createdAt: at.rcSecond,
      },
      {
        id: `${ROCICORP_RC_ID}-3`,
        postId: ROCICORP_RC_ID,
        authorId: ROCICORP_MATT_ACTOR_ID,
        text: "Happy to pair with whoever owns your schema file if the migration looks scary.",
        createdAt: at.rcThird,
      },
      {
        id: `${ROCICORP_PERMISSIONS_ID}-austin`,
        postId: ROCICORP_PERMISSIONS_ID,
        authorId: AUSTIN_MEMBER_ID,
        text: "The migration branch is ready and passes against staging with the release candidate.",
        createdAt: at.permAustin,
      },
      {
        id: `${ROCICORP_PERMISSIONS_ID}-matt`,
        postId: ROCICORP_PERMISSIONS_ID,
        authorId: ROCICORP_MATT_ACTOR_ID,
        text: "Nice. One thing to watch: rows with a null owner used to pass the old check silently. The new format rejects them.",
        createdAt: at.permMatt,
        editedAt: at.permMattEdited,
      },
      {
        id: `${ROCICORP_PERMISSIONS_ID}-bruno`,
        postId: ROCICORP_PERMISSIONS_ID,
        authorId: BRUNO_MEMBER_ID,
        text: "Good catch. We have eleven of those in staging, I'll backfill an owner before the rollout.",
        createdAt: at.permBruno,
        repliesToId: `${ROCICORP_PERMISSIONS_ID}-matt`,
      },
      {
        id: `${ROCICORP_PERMISSIONS_ID}-internal`,
        postId: ROCICORP_PERMISSIONS_ID,
        authorId: AUSTIN_MEMBER_ID,
        text: "Let's not promise Rocicorp a production date until the owner backfill is done.",
        createdAt: at.permInternal,
        internal: true,
      },
    ],
    decisions: [
      {
        id: ROCICORP_DECISION_ID,
        postId: ROCICORP_EARLY_ACCESS_ID,
        resolvedByMemberId: BRUNO_MEMBER_ID,
        ownerMemberIds: [AUSTIN_MEMBER_ID],
        titleText: "Rocicorp gets early access to the connected circles API",
        summaryText:
          "Rocicorp can build against the API now, on the understanding that the payload may change before general availability. Austin owns the handoff.",
        createdAt: at.decided,
      },
    ],
  });
  await tx.teamMessageBoardPostCommentReaction.createMany({
    data: Array.map(
      [
        { key: "aaron-thumbs", actorId: ROCICORP_AARON_ACTOR_ID, emoji: "👍", minutes: 3 },
        { key: "matt-thumbs", actorId: ROCICORP_MATT_ACTOR_ID, emoji: "👍", minutes: 6 },
        { key: "aaron-tada", actorId: ROCICORP_AARON_ACTOR_ID, emoji: "🎉", minutes: 7 },
      ],
      ({ key, actorId, emoji, minutes }) => ({
        id: `seedcx-reaction-rocicorp-${key}`,
        commentId: `${ROCICORP_PERMISSIONS_ID}-bruno`,
        actorId,
        emoji,
        createdAt: later(at.permBruno, { minutes }),
        updatedAt: later(at.permBruno, { minutes }),
      }),
    ),
  });
  await createConnectRows(tx, rocicorpConnectRows(clock));

  return {
    title: "Slack, active",
    name: "Rocicorp",
    slug: "rocicorp",
    connection: {
      connectionId: ROCICORP_CONNECTION_ID,
      linkNonce: ROCICORP_LINK_NONCE,
      invites,
    },
  };
};
