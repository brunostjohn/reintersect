import type { ConnectRows, SlackPeers } from "./types";
import { Array } from "effect";
import {
  earlier,
  fromSlack,
  later,
  objectIdFor,
  slackMirrorObject,
  slackTs,
  toSlack,
} from "./connectStatesKit";

export const ROCICORP_TEAM_ID = "seedcx-team-rocicorp";
export const ROCICORP_CONNECTION_ID = "seedcx-conn-rocicorp";
export const ROCICORP_INSTALLATION_ID = "seedcx-slack-rocicorp";
export const ROCICORP_LINK_NONCE = "seedcx-nonce-rocicorp";
export const ROCICORP_INVITE_TOKEN = "seedcx-invite-rocicorp";
export const ROCICORP_DECISION_ID = "seedcx-decision-rocicorp-early-access";
export const ROCICORP_AARON_ACTOR_ID = "seedcx-actor-rocicorp-aaron";
export const ROCICORP_MATT_ACTOR_ID = "seedcx-actor-rocicorp-matt";
export const ROCICORP_AARON_SLACK_USER_ID = "U05AARONBDM";
export const ROCICORP_MATT_SLACK_USER_ID = "U05MATTWLAW";
export const ROCICORP_EARLY_ACCESS_ID = "seedcx-rocicorp-early-access";
export const ROCICORP_RC_ID = "seedcx-rocicorp-rc";
export const ROCICORP_PERMISSIONS_ID = "seedcx-rocicorp-permissions";
export const ROCICORP_CHANGELOG_ID = "seedcx-rocicorp-changelog";

export const ROCICORP_PEERS = {
  hostPeerId: "seedcx-peer-rocicorp-host",
  slackPeerId: "seedcx-peer-rocicorp-slack",
} satisfies SlackPeers;

export const rocicorpClock = (now: Date) => {
  const earlyAccessAt = earlier(now, { days: 4 });
  const decidedAt = later(earlyAccessAt, { hours: 2 });
  const rcAt = earlier(now, { days: 2 });
  const permissionsAt = earlier(now, { days: 1 });
  const at = {
    connected: earlier(now, { days: 21 }),
    joined: earlier(now, { days: 20 }),
    earlyAccess: earlyAccessAt,
    earlyAaron: later(earlyAccessAt, { minutes: 40 }),
    earlyAustin: later(earlyAccessAt, { hours: 1 }),
    earlyAaronRc: later(earlyAccessAt, { hours: 1, minutes: 10 }),
    decided: decidedAt,
    rc: rcAt,
    rcSecond: later(rcAt, { minutes: 2 }),
    rcThird: later(rcAt, { minutes: 5 }),
    permissions: permissionsAt,
    permAustin: later(permissionsAt, { minutes: 25 }),
    permMatt: later(permissionsAt, { minutes: 50 }),
    permMattEdited: later(permissionsAt, { minutes: 58 }),
    permBruno: later(permissionsAt, { minutes: 70 }),
    permInternal: later(permissionsAt, { minutes: 80 }),
    changelog: earlier(now, { hours: 3 }),
  };
  const ts = {
    earlyAccess: slackTs(later(at.earlyAccess, { seconds: 2 }), 11),
    earlyAaron: slackTs(at.earlyAaron, 12),
    earlyAustin: slackTs(later(at.earlyAustin, { seconds: 2 }), 13),
    earlyAaronRc: slackTs(at.earlyAaronRc, 14),
    decision: slackTs(later(at.decided, { seconds: 3 }), 15),
    rc: slackTs(at.rc, 21),
    rcSecond: slackTs(at.rcSecond, 22),
    rcThird: slackTs(at.rcThird, 23),
    permissions: slackTs(later(at.permissions, { seconds: 2 }), 31),
    permAustin: slackTs(later(at.permAustin, { seconds: 2 }), 32),
    permMatt: slackTs(at.permMatt, 33),
    permBruno: slackTs(later(at.permBruno, { seconds: 2 }), 34),
  };

  return { at, ts };
};

const rocicorpObjects = ({ at, ts }: ReturnType<typeof rocicorpClock>) => [
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-early-access",
    kind: "post",
    hostRowId: ROCICORP_EARLY_ACCESS_ID,
    ts: ts.earlyAccess,
    createdAt: at.earlyAccess,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-early-access-aaron",
    kind: "reply",
    slackOrigin: true,
    hostRowId: `${ROCICORP_EARLY_ACCESS_ID}-aaron`,
    ts: ts.earlyAaron,
    anchorTs: ts.earlyAccess,
    rootKey: "rocicorp-early-access",
    createdAt: at.earlyAaron,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-early-access-austin",
    kind: "reply",
    hostRowId: `${ROCICORP_EARLY_ACCESS_ID}-austin`,
    ts: ts.earlyAustin,
    anchorTs: ts.earlyAccess,
    rootKey: "rocicorp-early-access",
    createdAt: at.earlyAustin,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-early-access-aaron-rc",
    kind: "reply",
    slackOrigin: true,
    hostRowId: `${ROCICORP_EARLY_ACCESS_ID}-aaron-rc`,
    ts: ts.earlyAaronRc,
    anchorTs: ts.earlyAccess,
    rootKey: "rocicorp-early-access",
    createdAt: at.earlyAaronRc,
  }),
  {
    id: objectIdFor("rocicorp-decision"),
    kind: "decision" as const,
    originPeerId: ROCICORP_PEERS.hostPeerId,
    originRowId: ROCICORP_DECISION_ID,
    rootObjectId: objectIdFor("rocicorp-early-access"),
    parentObjectId: objectIdFor("rocicorp-early-access"),
    createdAt: at.decided,
    replicas: [
      { peerId: ROCICORP_PEERS.slackPeerId, slackTs: ts.decision, slackAnchorTs: ts.earlyAccess },
    ],
  },
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-rc",
    kind: "post",
    slackOrigin: true,
    hostRowId: ROCICORP_RC_ID,
    ts: ts.rc,
    createdAt: at.rc,
    burstState: {
      anchorId: ts.rc,
      memberIds: [ts.rc, ts.rcSecond, ts.rcThird],
      openUntil: later(at.rc, { minutes: 10 }).toISOString(),
      title: "Heads up: zero-cache 0.24 is cutting a release candidate tomorrow",
      acknowledged: true,
    },
  }),
  ...Array.map(
    [
      { suffix: "2", ts: ts.rcSecond, createdAt: at.rcSecond },
      { suffix: "3", ts: ts.rcThird, createdAt: at.rcThird },
    ],
    (member) =>
      slackMirrorObject({
        peers: ROCICORP_PEERS,
        key: `rocicorp-rc-${member.suffix}`,
        kind: "reply",
        slackOrigin: true,
        hostRowId: `${ROCICORP_RC_ID}-${member.suffix}`,
        ts: member.ts,
        anchorTs: ts.rc,
        rootKey: "rocicorp-rc",
        createdAt: member.createdAt,
      }),
  ),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-permissions",
    kind: "post",
    hostRowId: ROCICORP_PERMISSIONS_ID,
    ts: ts.permissions,
    createdAt: at.permissions,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-permissions-austin",
    kind: "reply",
    hostRowId: `${ROCICORP_PERMISSIONS_ID}-austin`,
    ts: ts.permAustin,
    anchorTs: ts.permissions,
    rootKey: "rocicorp-permissions",
    createdAt: at.permAustin,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-permissions-matt",
    kind: "reply",
    slackOrigin: true,
    hostRowId: `${ROCICORP_PERMISSIONS_ID}-matt`,
    ts: ts.permMatt,
    anchorTs: ts.permissions,
    rootKey: "rocicorp-permissions",
    createdAt: at.permMatt,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-permissions-bruno",
    kind: "reply",
    hostRowId: `${ROCICORP_PERMISSIONS_ID}-bruno`,
    ts: ts.permBruno,
    anchorTs: ts.permissions,
    rootKey: "rocicorp-permissions",
    parentKey: "rocicorp-permissions-matt",
    createdAt: at.permBruno,
  }),
  slackMirrorObject({
    peers: ROCICORP_PEERS,
    key: "rocicorp-changelog",
    kind: "post",
    hostRowId: ROCICORP_CHANGELOG_ID,
    createdAt: at.changelog,
  }),
];

const rocicorpDeliveries = ({ at, ts }: ReturnType<typeof rocicorpClock>) => [
  toSlack(ROCICORP_PEERS, {
    objectKind: "post",
    op: "insert",
    sourceRowId: ROCICORP_EARLY_ACCESS_ID,
    sourceRootId: ROCICORP_EARLY_ACCESS_ID,
    createdAt: at.earlyAccess,
  }),
  fromSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: ts.earlyAaron,
    sourceRootId: ts.earlyAccess,
    externalEventId: "Ev0SEEDCX011",
    createdAt: at.earlyAaron,
  }),
  toSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: `${ROCICORP_EARLY_ACCESS_ID}-austin`,
    sourceRootId: ROCICORP_EARLY_ACCESS_ID,
    createdAt: at.earlyAustin,
  }),
  fromSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: ts.earlyAaronRc,
    sourceRootId: ts.earlyAccess,
    externalEventId: "Ev0SEEDCX012",
    createdAt: at.earlyAaronRc,
  }),
  toSlack(ROCICORP_PEERS, {
    objectKind: "decision",
    op: "insert",
    sourceRowId: ROCICORP_DECISION_ID,
    sourceRootId: ROCICORP_EARLY_ACCESS_ID,
    externalEventId: `decision:${ROCICORP_DECISION_ID}`,
    createdAt: at.decided,
  }),
  ...Array.map(
    [
      { ts: ts.rc, createdAt: at.rc },
      { ts: ts.rcSecond, createdAt: at.rcSecond },
      { ts: ts.rcThird, createdAt: at.rcThird },
    ],
    (message, index) =>
      fromSlack(ROCICORP_PEERS, {
        objectKind: "post",
        op: "insert",
        sourceRowId: message.ts,
        sourceRootId: message.ts,
        externalEventId: `Ev0SEEDCX02${index + 1}`,
        createdAt: message.createdAt,
      }),
  ),
  toSlack(ROCICORP_PEERS, {
    objectKind: "post",
    op: "insert",
    sourceRowId: ROCICORP_PERMISSIONS_ID,
    sourceRootId: ROCICORP_PERMISSIONS_ID,
    createdAt: at.permissions,
  }),
  toSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: `${ROCICORP_PERMISSIONS_ID}-austin`,
    sourceRootId: ROCICORP_PERMISSIONS_ID,
    createdAt: at.permAustin,
  }),
  fromSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: ts.permMatt,
    sourceRootId: ts.permissions,
    externalEventId: "Ev0SEEDCX031",
    createdAt: at.permMatt,
  }),
  fromSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "update",
    sourceRowId: ts.permMatt,
    sourceRootId: ts.permissions,
    externalEventId: "Ev0SEEDCX032",
    createdAt: at.permMattEdited,
  }),
  toSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: `${ROCICORP_PERMISSIONS_ID}-bruno`,
    sourceRootId: ROCICORP_PERMISSIONS_ID,
    createdAt: at.permBruno,
  }),
  ...Array.makeBy(3, (index) =>
    fromSlack(ROCICORP_PEERS, {
      objectKind: "post",
      op: "update",
      sourceRowId: ts.permBruno,
      sourceRootId: ts.permBruno,
      externalEventId: `Ev0SEEDCX03${index + 3}`,
      createdAt: later(at.permBruno, { minutes: 3 + index * 4 }),
    }),
  ),
  toSlack(ROCICORP_PEERS, {
    objectKind: "reply",
    op: "insert",
    sourceRowId: `${ROCICORP_PERMISSIONS_ID}-internal`,
    sourceRootId: ROCICORP_PERMISSIONS_ID,
    createdAt: at.permInternal,
    state: "skipped",
    lastErrorCode: "internal",
  }),
  toSlack(ROCICORP_PEERS, {
    objectKind: "post",
    op: "insert",
    sourceRowId: ROCICORP_CHANGELOG_ID,
    sourceRootId: ROCICORP_CHANGELOG_ID,
    createdAt: at.changelog,
    state: "dead",
    lastErrorCode: "msg_too_long",
  }),
];

export const rocicorpConnectRows = (clock: ReturnType<typeof rocicorpClock>) =>
  ({
    connectionId: ROCICORP_CONNECTION_ID,
    objects: rocicorpObjects(clock),
    deliveries: rocicorpDeliveries(clock),
  }) satisfies ConnectRows;
