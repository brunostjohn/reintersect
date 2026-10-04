// i18n-ignore-file: Storybook and test fixture data, never rendered by the app

import type { ConnectPeerState, OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { ConnectCallMirrorPerson } from "@reintersect/database/browser";
import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { CallMirror } from "$lib/components/calls/callMirror";
import { CALL_FIXTURE_NOW, CALL_SUMMARY_FIXTURE } from "./callFixtures";

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

export const MIRROR_ORIGIN_PEER_ID = "peer-rocicorp";

export const MIRROR_OWN_PEER_ID = "peer-reintersect-copy";

export const MIRROR_ORIGIN_WORKSPACE = "Rocicorp";

type MirrorPersonOverrides = Partial<ConnectCallMirrorPerson> &
  Pick<ConnectCallMirrorPerson, "name">;

export const mirrorPersonFixture = (overrides: MirrorPersonOverrides): ConnectCallMirrorPerson => {
  const slug = overrides.name.split(" ")[0]?.toLowerCase() ?? "person";

  return {
    key: `participant-${slug}`,
    identity: `member:${slug}`,
    kind: "external",
    actorId: `actor-${slug}`,
    workspaceName: MIRROR_ORIGIN_WORKSPACE,
    avatarUrl: null,
    present: false,
    joined: true,
    invited: false,
    rsvp: null,
    handle: null,
    ...overrides,
  };
};

export const MIRROR_PEOPLE: readonly ConnectCallMirrorPerson[] = [
  mirrorPersonFixture({ name: "Dana Okafor", handle: "m1", present: true }),
  mirrorPersonFixture({ name: "Kofi Mensah", handle: "m2", present: true }),
  mirrorPersonFixture({
    name: "Ada Lovelace",
    identity: "external:actor-ada",
    kind: "local",
    workspaceName: null,
    handle: "g1",
    present: true,
  }),
  mirrorPersonFixture({
    name: "Priya Shah",
    kind: "guest",
    identity: "guest:priya",
    actorId: null,
    workspaceName: null,
    handle: "g2",
  }),
];

const INVITED_PEOPLE: readonly ConnectCallMirrorPerson[] = [
  mirrorPersonFixture({ name: "Dana Okafor", joined: false, invited: true, rsvp: "going" }),
  mirrorPersonFixture({ name: "Kofi Mensah", joined: false, invited: true, rsvp: "maybe" }),
  mirrorPersonFixture({
    name: "Ada Lovelace",
    identity: "external:actor-ada",
    kind: "local",
    workspaceName: null,
    joined: false,
    invited: true,
    rsvp: null,
  }),
];

type MirrorFixtureOverrides = Omit<Partial<CallMirror>, "people"> & {
  readonly people?: CallMirror["people"] | readonly ConnectCallMirrorPerson[];
};

export const callMirrorFixture = (overrides: MirrorFixtureOverrides = {}): CallMirror =>
  ({
    id: "mirror-1",
    originPeerId: MIRROR_ORIGIN_PEER_ID,
    originCallId: "origin-call-1",
    organizationId: "organization-story",
    teamId: "team-1",
    postId: "post-1",
    createdByActorId: "actor-dana",
    originWorkspaceName: MIRROR_ORIGIN_WORKSPACE,
    status: "live",
    title: "Pricing review with Rocicorp",
    scheduledFor: null,
    durationMinutes: null,
    timeZone: null,
    startedAt: CALL_FIXTURE_NOW - 18 * MINUTE,
    endedAt: null,
    endReason: null,
    durationSeconds: null,
    presentCount: 3,
    processingStatus: "pending",
    degraded: false,
    degradedGapMinutes: null,
    people: MIRROR_PEOPLE,
    summary: null,
    summaryAt: null,
    recapDeletedAt: null,
    createdAt: CALL_FIXTURE_NOW - 20 * MINUTE,
    updatedAt: CALL_FIXTURE_NOW,
    createdByActor: undefined,
    ...overrides,
  }) as unknown as CallMirror;

const ENDED = {
  status: "ended",
  presentCount: 0,
  startedAt: CALL_FIXTURE_NOW - 3 * HOUR,
  endedAt: CALL_FIXTURE_NOW - 2 * HOUR,
  durationSeconds: 2310,
  people: MIRROR_PEOPLE.map((person) => ({ ...person, present: false })),
} as const;

export const mirrorStateFixtures = (nowMs: number) => {
  const shift = nowMs - CALL_FIXTURE_NOW;
  const at = (ms: number) => ms + shift;

  return {
    live: callMirrorFixture({ id: "mirror-live", startedAt: at(CALL_FIXTURE_NOW - 18 * MINUTE) }),
    live_empty: callMirrorFixture({
      id: "mirror-live-empty",
      presentCount: 0,
      people: ENDED.people,
      startedAt: at(CALL_FIXTURE_NOW - 40 * MINUTE),
    }),
    scheduled: callMirrorFixture({
      id: "mirror-scheduled",
      status: "scheduled",
      title: "Quarterly planning with Rocicorp",
      startedAt: null,
      presentCount: 0,
      scheduledFor: at(CALL_FIXTURE_NOW + 26 * HOUR),
      durationMinutes: 45,
      people: INVITED_PEOPLE,
      createdAt: at(CALL_FIXTURE_NOW - 30 * MINUTE),
    }),
    scheduled_joinable: callMirrorFixture({
      id: "mirror-soon",
      status: "scheduled",
      startedAt: null,
      presentCount: 0,
      scheduledFor: at(CALL_FIXTURE_NOW + 9 * MINUTE),
      durationMinutes: 30,
      people: INVITED_PEOPLE,
    }),
    ended_working: callMirrorFixture({
      id: "mirror-working",
      ...ENDED,
      processingStatus: "summarizing",
    }),
    ended_summary: callMirrorFixture({
      id: "mirror-summary",
      ...ENDED,
      processingStatus: "ready",
      summary: CALL_SUMMARY_FIXTURE,
      summaryAt: at(CALL_FIXTURE_NOW - HOUR),
    }),
    ended_no_transcript: callMirrorFixture({
      id: "mirror-skipped",
      ...ENDED,
      processingStatus: "skipped",
    }),
    ended_failed: callMirrorFixture({ id: "mirror-failed", ...ENDED, processingStatus: "failed" }),
    ended_recap_deleted: callMirrorFixture({
      id: "mirror-recap-deleted",
      ...ENDED,
      processingStatus: "ready",
      recapDeletedAt: at(CALL_FIXTURE_NOW - HOUR),
    }),
  };
};

const connectPeer = (
  id: string,
  role: ConnectPeerState["role"],
  status: ConnectPeerStatus,
): ConnectPeerState => ({
  id,
  kind: "reintersect",
  role,
  status,
  displayName: role === "host" ? MIRROR_ORIGIN_WORKSPACE : "Reintersect",
  avatarUrl: null,
  organizationId: null,
  statusReason: null,
  disconnectedAt: status === "disconnected" ? CALL_FIXTURE_NOW - HOUR : null,
  updatedAt: CALL_FIXTURE_NOW - HOUR,
});

export const mirrorConnectionFixture = (originStatus: ConnectPeerStatus): OwnConnectPeer => {
  const own = connectPeer(MIRROR_OWN_PEER_ID, "peer", "active");

  return {
    ...own,
    connection: { peers: [connectPeer(MIRROR_ORIGIN_PEER_ID, "host", originStatus), own] },
  };
};
