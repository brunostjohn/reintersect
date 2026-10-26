// i18n-ignore-file: storybook fixtures for Activity detail panes with a primary action

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { CallRecord } from "$lib/components/calls/callRecord";
import type { ActivityItemSource } from "./activityEntry";
import { Array, Predicate } from "effect";
import { CALL_SUMMARY_FIXTURE, callFixture } from "$lib/components/calls/block/callFixtures";
import { STORY_NOW, STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  circleRow,
  FAILED,
  LOADING_MANY,
  LOADING_ONE,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";
import { DM_STORY_PARTNER } from "$lib/components/dms/dmStoryFixtures";

const HOUR = 3_600_000;

type CallRecordInvites = CallRecord["invites"];

const FABIA = {
  id: "member-fabia",
  user: { firstName: "Fabia", lastName: "Brennan", image: null },
};

const CIRCLE = {
  id: circleRow.id,
  name: circleRow.name,
  emoji: circleRow.emoji,
  slug: circleRow.slug,
  kind: circleRow.kind,
};

export const CIRCLE_ADDED_ID = "activity-circle-added";

export const CIRCLE_LOADING_ID = "activity-circle-loading";

export const CIRCLE_FAILED_ID = "activity-circle-failed";

export const CIRCLE_MISSING_ID = "activity-circle-missing";

export const CIRCLE_QUIET_ID = "activity-circle-quiet";

export const CALL_BARE_ID = "activity-call-bare";

export const CALL_AGENDA_ID = "activity-call-agenda";

export const CALL_CHAT_ID = "activity-call-chat";

export const CALL_DM_ID = "activity-call-dm";

export const CALL_INVITED_ID = "activity-call-invited";

export const CALL_AGENDA =
  "1. Where the importer stands after the 0.9 cut\n2. Which partners get early access, and in what order\n3. The pricing page copy and the enterprise tier\n4. Who owns the launch email, the demo cut and the changelog\n5. Anything blocking Thursday";

export const CIRCLE_DESCRIPTION =
  "Where the backend crew plans releases, triages incidents and argues about connection pools.";

export const CALL_LIVE_ID = "activity-call-live";

export const CALL_SOON_ID = "activity-call-soon";

export const CALL_LATER_ID = "activity-call-later";

export const CALL_RECAP_ID = "activity-call-recap";

export const CALL_WORKING_ID = "activity-call-working";

export const CALL_CANCELLED_ID = "activity-call-cancelled";

export const CALL_LOADING_ID = "activity-call-loading";

export const CALL_FAILED_ID = "activity-call-failed";

export const CALL_MISSING_ID = "activity-call-missing";

export const CALL_POST_ID = "post-launch-call";

const MINUTE = 60_000;

const CLOCK_NOW = Date.now();

const CALLS = {
  "call-live": callFixture({
    id: "call-live",
    postId: CALL_POST_ID,
    title: "Launch readiness check-in",
    startedAt: CLOCK_NOW - 12 * MINUTE,
  }),
  "call-soon": callFixture({
    id: "call-soon",
    postId: CALL_POST_ID,
    status: "scheduled",
    title: "Launch readiness check-in",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 12 * MINUTE,
  }),
  "call-later": callFixture({
    id: "call-later",
    postId: CALL_POST_ID,
    status: "scheduled",
    title: "Rollout go/no-go",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 26 * HOUR,
  }),
  "call-recap": callFixture({
    id: "call-recap",
    postId: CALL_POST_ID,
    status: "ended",
    title: "Importer launch plan",
    presentCount: 0,
    durationSeconds: 1452,
    processingStatus: "ready",
    summary: CALL_SUMMARY_FIXTURE,
  }),
  "call-working": callFixture({
    id: "call-working",
    postId: CALL_POST_ID,
    status: "ended",
    title: "Pricing review",
    presentCount: 0,
    durationSeconds: 1800,
    processingStatus: "summarizing",
  }),
  "call-pricing-review": callFixture({
    id: "call-pricing-review",
    status: "scheduled",
    title: "Pricing review",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 10 * MINUTE,
  }),
  "call-importer-plan": callFixture({
    id: "call-importer-plan",
    status: "ended",
    title: "Importer launch plan",
    presentCount: 0,
    durationSeconds: 2100,
    processingStatus: "ready",
    summary: CALL_SUMMARY_FIXTURE,
  }),
  "call-bramble": callFixture({
    id: "call-bramble",
    teamId: "circle-partners",
    postId: "post-bramble",
    status: "ended",
    title: "Bramble rate limits",
  }),
  "call-bare": callFixture({
    id: "call-bare",
    status: "scheduled",
    title: "Quick sync",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 3 * HOUR,
    participants: [],
  }),
  "call-agenda": callFixture({
    id: "call-agenda",
    status: "scheduled",
    title: "Launch planning",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 5 * HOUR,
    note: CALL_AGENDA,
  }),
  "call-chat-standup": callFixture({
    id: "call-chat-standup",
    status: "scheduled",
    title: "Importer standup",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 3 * HOUR,
    participants: [],
  }),
  "call-dm-importer": callFixture({
    id: "call-dm-importer",
    teamId: null,
    postId: null,
    dmMemberAId: DM_STORY_PARTNER.id,
    dmMemberBId: STORY_VIEWER,
    status: "ended",
    title: "Importer cut",
    presentCount: 0,
    durationSeconds: 640,
    processingStatus: "skipped",
    participants: [],
  }),
  "call-invited": callFixture({
    id: "call-invited",
    status: "scheduled",
    title: "Bramble sync",
    startedAt: null,
    presentCount: 0,
    scheduledFor: CLOCK_NOW + 26 * HOUR,
    participants: [],
    invites: [
      {
        id: "invite-jo",
        email: "jo@bramble.dev",
        cancelledAt: null,
        participantId: null,
        rsvp: "going",
        rsvpAt: CLOCK_NOW - 2 * HOUR,
      },
      {
        id: "invite-rui",
        email: "rui@bramble.dev",
        cancelledAt: null,
        participantId: null,
        rsvp: "declined",
        rsvpAt: CLOCK_NOW - HOUR,
      },
      { id: "invite-mae", email: "mae@bramble.dev", cancelledAt: null, participantId: null },
      { id: "invite-gone", email: "old@bramble.dev", cancelledAt: CLOCK_NOW, participantId: null },
    ] as unknown as CallRecordInvites,
  }),
  "call-cancelled": callFixture({
    id: "call-cancelled",
    postId: CALL_POST_ID,
    status: "cancelled",
    title: "Design crit",
    presentCount: 0,
  }),
} as const;

const CALLS_BY_ID = new Map(Object.entries(CALLS));

const SLOW_CALL_ID = "call-slow";

const BROKEN_CALL_ID = "call-broken";

const callItem = (
  id: string,
  subjectId: string,
  reason: ActivityItemSource["reason"],
): ActivityItemSource => ({
  title: CALLS_BY_ID.get(subjectId)?.title ?? "Launch readiness check-in",
  id,
  subjectKind: "call",
  subjectId,
  hasOpenRequest: reason !== "callSummary",
  reason,
  postId: CALL_POST_ID,
  titleByMachine: false,
  primaryVerb: null,
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 30 * MINUTE,
  reasonActor: null,
  circle: CIRCLE,
  card: null,
});

const SLOW_CIRCLE_ID = "circle-slow";

const BROKEN_CIRCLE_ID = "circle-broken";

const GONE_CIRCLE_ID = "circle-gone";

const circleItem = (id: string, subjectId: string, hoursAgo: number): ActivityItemSource => ({
  id,
  subjectKind: "circle",
  subjectId,
  hasOpenRequest: false,
  reason: "addedToCircle",
  postId: null,
  title: circleRow.name,
  titleByMachine: false,
  primaryVerb: null,
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - hoursAgo * HOUR,
  reasonActor: FABIA,
  circle: CIRCLE,
  card: null,
});

export const CTA_ROWS: ReadonlyArray<ActivityItemSource> = [
  circleItem(CIRCLE_ADDED_ID, circleRow.id, 1),
  circleItem(CIRCLE_LOADING_ID, SLOW_CIRCLE_ID, 5),
  circleItem(CIRCLE_FAILED_ID, BROKEN_CIRCLE_ID, 6),
  circleItem(CIRCLE_MISSING_ID, GONE_CIRCLE_ID, 7),
  callItem(CALL_LIVE_ID, "call-live", "callLive"),
  callItem(CALL_SOON_ID, "call-soon", "callSoon"),
  callItem(CALL_LATER_ID, "call-later", "callScheduled"),
  callItem(CALL_RECAP_ID, "call-recap", "callRecapToSend"),
  callItem(CALL_WORKING_ID, "call-working", "callSummary"),
  callItem(CALL_CANCELLED_ID, "call-cancelled", "callScheduled"),
  callItem(CALL_LOADING_ID, SLOW_CALL_ID, "callSoon"),
  callItem(CALL_FAILED_ID, BROKEN_CALL_ID, "callSoon"),
  callItem(CALL_MISSING_ID, "call-gone", "callSoon"),
  callItem(CALL_BARE_ID, "call-bare", "callScheduled"),
  callItem(CALL_AGENDA_ID, "call-agenda", "callScheduled"),
  circleItem(CIRCLE_QUIET_ID, "circle-quiet", 8),
  callItem(CALL_CHAT_ID, "call-chat-standup", "callScheduled"),
  { ...callItem(CALL_DM_ID, "call-dm-importer", "callSummary"), circle: null, postId: null },
  callItem(CALL_INVITED_ID, "call-invited", "callScheduled"),
];

const argOf = (args: unknown, key: string) =>
  Predicate.isRecord(args) && typeof args[key] === "string" ? args[key] : undefined;

const circleView = (args: unknown): StoryZeroView => {
  const circleId = argOf(args, "circleId");

  if (circleId === SLOW_CIRCLE_ID) return LOADING_ONE;
  if (circleId === BROKEN_CIRCLE_ID) return FAILED;
  if (circleId === "circle-quiet") {
    return view({ ...circleRow, id: "circle-quiet", description: null });
  }

  return view(
    circleId === circleRow.id ? { ...circleRow, description: CIRCLE_DESCRIPTION } : undefined,
  );
};

const memberCountView = (args: unknown): StoryZeroView =>
  argOf(args, "circleSlug") === circleRow.slug
    ? view(Array.map(circleRow.teamMembers, ({ id }) => ({ id })))
    : LOADING_MANY;

const callView = (args: unknown): StoryZeroView => {
  const callId = argOf(args, "callId") ?? "";

  if (callId === SLOW_CALL_ID) return LOADING_ONE;
  if (callId === BROKEN_CALL_ID) return FAILED;

  return view(CALLS_BY_ID.get(callId));
};

export const CTA_VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
  "calls.byId": callView,
  "circles.byId": circleView,
  "circles.memberPage": memberCountView,
};
