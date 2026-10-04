import type { CallRecord, CallRecordParticipant } from "$lib/components/calls/callRecord";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import {
  STORY_AVATAR_KEY,
  STORY_AVATAR_TRANSFORMED_AT,
} from "$lib/components/calls/stories/fixtures";

export const CALL_FIXTURE_NOW = Date.UTC(2026, 8, 24, 15, 0);

export const STORY_VIEWER_MEMBER_ID = "member-story";

const MINUTE = 60_000;

const AVATARS: Readonly<Record<string, number | null>> = {
  Sam: STORY_AVATAR_TRANSFORMED_AT,
  Noor: null,
};

const user = (firstName: string, lastName: string) => ({
  id: `user-${firstName.toLowerCase()}`,
  firstName,
  lastName,
  name: `${firstName} ${lastName}`,
  image: firstName in AVATARS ? STORY_AVATAR_KEY : null,
  imageTransformedAt: AVATARS[firstName] ?? null,
});

export const callParticipantFixture = (
  overrides: Partial<CallRecordParticipant> & { firstName?: string },
): CallRecordParticipant => {
  const { firstName = "Ada", ...rest } = overrides;

  return {
    id: `participant-${firstName.toLowerCase()}`,
    callId: "call-1",
    kind: "member",
    identity: `member:member-${firstName.toLowerCase()}`,
    memberId: `member-${firstName.toLowerCase()}`,
    guestName: null,
    guestEmail: null,
    inviteId: null,
    invitedAt: null,
    present: false,
    firstJoinedAt: CALL_FIXTURE_NOW - 30 * MINUTE,
    lastJoinedAt: null,
    lastLeftAt: null,
    joinCount: 1,
    rsvp: null,
    rsvpAt: null,
    rsvpSource: null,
    createdAt: CALL_FIXTURE_NOW - 40 * MINUTE,
    member: { id: `member-${firstName.toLowerCase()}`, user: user(firstName, "Lovelace") },
    actor: null,
    ...rest,
  } as unknown as CallRecordParticipant;
};

interface ExternalParticipantFixtureOptions extends Partial<CallRecordParticipant> {
  readonly name: string;
  readonly workspace: string;
}

export const externalParticipantFixture = ({
  name,
  workspace,
  ...overrides
}: ExternalParticipantFixtureOptions) => {
  const slug = name.split(" ")[0]?.toLowerCase() ?? "external";

  return callParticipantFixture({
    firstName: slug,
    id: `participant-external-${slug}`,
    kind: "external",
    identity: `external:actor-${slug}`,
    memberId: null,
    member: null,
    guestName: name,
    actorId: `actor-${slug}`,
    actor: {
      id: `actor-${slug}`,
      kind: "external",
      displayName: name,
      avatarUrl: null,
      externalWorkspaceName: workspace,
      member: undefined,
      appStream: undefined,
      sourcePeer: undefined,
    },
    ...overrides,
  } as Partial<CallRecordParticipant> & { firstName: string });
};

export const callFixture = (overrides: Partial<CallRecord> = {}): CallRecord =>
  ({
    id: "call-1",
    organizationId: "organization-1",
    teamId: "team-1",
    postId: "post-1",
    createdById: "member-ada",
    status: "live",
    title: null,
    scheduledFor: null,
    durationMinutes: null,
    timeZone: null,
    note: null,
    shareToken: "share-token",
    roomName: "call_call-1",
    roomSid: null,
    startedAt: CALL_FIXTURE_NOW - 24 * MINUTE - 12_000,
    endedAt: null,
    endedById: null,
    endReason: null,
    durationSeconds: null,
    lastMemberLeftAt: null,
    presentCount: 3,
    presentMemberCount: 3,
    timelineOriginMs: null,
    transcriptVersion: 0,
    processingStatus: "pending",
    processingFailure: null,
    degraded: false,
    degradedGapMinutes: null,
    liveHeadline: null,
    liveHeadlineAt: null,
    summary: null,
    summaryPromptVersion: null,
    summaryTranscriptVersion: null,
    summaryModel: null,
    summaryAt: null,
    scheduleSequence: 0,
    recapDeletedAt: null,
    recapDeletedById: null,
    createdAt: CALL_FIXTURE_NOW - 40 * MINUTE,
    updatedAt: CALL_FIXTURE_NOW,
    participants: [
      callParticipantFixture({ firstName: "Ada", present: true }),
      callParticipantFixture({ firstName: "Sam", present: true }),
      callParticipantFixture({ firstName: "Noor", present: true }),
    ],
    invites: [],
    createdBy: { id: "member-ada", user: user("Ada", "Lovelace") },
    ...overrides,
  }) as unknown as CallRecord;

export const CALL_SUMMARY_FIXTURE = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Ship the onboarding checklist behind a flag on Monday",
  overview: {
    text: "The team agreed the checklist is ready for a staged rollout and walked through the two risks left in the import step.",
    cites: ["s3", "s8"],
  },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    {
      owner: "m1",
      text: "Add retry telemetry to the importer.",
      due: "2026-09-28",
      cites: ["s33"],
    },
    { owner: null, text: "Draft the support note.", due: null, cites: ["s40"] },
  ],
  topics: [
    {
      title: "Rollout",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "Roll out to 10% of new workspaces first.", cites: ["s30"] },
        {
          _tag: "point",
          text: "Support wants a heads-up a day before rollout.",
          details: [],
          cites: ["s20", "s21"],
        },
      ],
    },
    {
      title: "Import risks",
      purpose: "decide",
      items: [
        {
          _tag: "point",
          text: "Import retries are the only open reliability risk.",
          details: ["Retries fire on about 2% of large imports."],
          cites: ["s12"],
        },
        {
          _tag: "question",
          text: "Do we need a kill switch per workspace?",
          askedBy: "m1",
          answer: null,
          cites: ["s44"],
        },
      ],
    },
  ],
} satisfies CallSummary;

const HOUR = 60 * MINUTE;

const ENDED = {
  status: "ended",
  presentCount: 0,
  presentMemberCount: 0,
  startedAt: CALL_FIXTURE_NOW - 3 * HOUR,
  endedAt: CALL_FIXTURE_NOW - 2 * HOUR,
  durationSeconds: 1452,
} as const;

export const callStateFixtures = (nowMs: number) => {
  const shift = nowMs - CALL_FIXTURE_NOW;
  const at = (ms: number) => ms + shift;

  return {
    live: callFixture({ id: "call-live", startedAt: at(CALL_FIXTURE_NOW - 24 * MINUTE) }),
    live_empty: callFixture({
      id: "call-live-empty",
      presentCount: 0,
      startedAt: at(CALL_FIXTURE_NOW - 40 * MINUTE),
    }),
    scheduled: callFixture({
      id: "call-scheduled",
      status: "scheduled",
      title: "Rollout go/no-go",
      startedAt: null,
      presentCount: 0,
      createdById: "member-story",
      scheduledFor: at(CALL_FIXTURE_NOW + 26 * HOUR),
      durationMinutes: 30,
      note: "Walk through the rollout plan and the import risks.",
      participants: [
        callParticipantFixture({
          firstName: "Ada",
          memberId: STORY_VIEWER_MEMBER_ID,
          invitedAt: CALL_FIXTURE_NOW,
          firstJoinedAt: null,
          rsvp: "going",
        }),
        callParticipantFixture({
          firstName: "Sam",
          invitedAt: CALL_FIXTURE_NOW,
          firstJoinedAt: null,
          rsvp: "going",
        }),
        callParticipantFixture({
          firstName: "Noor",
          invitedAt: CALL_FIXTURE_NOW,
          firstJoinedAt: null,
          rsvp: "maybe",
        }),
        callParticipantFixture({
          firstName: "Lena",
          invitedAt: CALL_FIXTURE_NOW,
          firstJoinedAt: null,
        }),
      ],
      invites: [
        { id: "invite-1", email: "priya@example.com", cancelledAt: null, rsvp: "going" },
        { id: "invite-2", email: "tom@example.com", cancelledAt: null, rsvp: "declined" },
      ] as unknown as CallRecord["invites"],
    }),
    scheduled_joinable: callFixture({
      id: "call-soon",
      status: "scheduled",
      startedAt: null,
      presentCount: 0,
      scheduledFor: at(CALL_FIXTURE_NOW + 12 * MINUTE),
      durationMinutes: 45,
    }),
    ended_working: callFixture({ id: "call-working", ...ENDED, processingStatus: "transcribing" }),
    ended_summary: callFixture({
      id: "call-summary",
      ...ENDED,
      processingStatus: "ready",
      summary: CALL_SUMMARY_FIXTURE,
      degraded: true,
      degradedGapMinutes: 4,
    }),
    ended_no_transcript: callFixture({ id: "call-skipped", ...ENDED, processingStatus: "skipped" }),
    ended_failed: callFixture({ id: "call-failed", ...ENDED, processingStatus: "failed" }),
    ended_recap_deleted: callFixture({
      id: "call-recap-deleted",
      ...ENDED,
      title: "Rollout go/no-go",
      processingStatus: "ready",
      recapDeletedAt: at(CALL_FIXTURE_NOW - HOUR),
      recapDeletedById: "member-ada",
      participants: [
        callParticipantFixture({ firstName: "Ada" }),
        callParticipantFixture({ firstName: "Sam" }),
        callParticipantFixture({ firstName: "Noor" }),
      ],
    }),
  };
};
