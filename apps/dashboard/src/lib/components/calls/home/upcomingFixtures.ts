import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { UpcomingCall, UpcomingCallRow, UpcomingMirror } from "./types";
import {
  callParticipantFixture,
  callStateFixtures,
  STORY_VIEWER_MEMBER_ID,
} from "$lib/components/calls/block/callFixtures";
import {
  mirrorConnectionFixture,
  mirrorStateFixtures,
} from "$lib/components/calls/block/mirrorFixtures";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const titleDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface UpcomingPlace {
  readonly conversation: string;
  readonly circle: readonly [emoji: string, name: string, slug: string];
}

const place = ({ conversation, circle: [emoji, name, slug] }: UpcomingPlace) => ({
  post: { id: "post-1", title: titleDocument(conversation) },
  team: { id: `team-${slug}`, name, emoji, slug },
});

export const upcomingFixtures = (nowMs: number) => {
  const calls = callStateFixtures(nowMs);

  return {
    live: {
      ...calls.live,
      ...place({
        conversation: "Import retries keep failing",
        circle: ["🛠️", "Platform", "platform"],
      }),
    },
    soon: {
      ...calls.scheduled,
      id: "call-soon",
      scheduledFor: nowMs + 9 * MINUTE,
      title: null,
      ...place({
        conversation: "Pricing page before the beta opens",
        circle: ["🚀", "Product", "product"],
      }),
    },
    tomorrow: {
      ...calls.scheduled,
      ...place({
        conversation: "Onboarding checklist rollout",
        circle: ["🚀", "Product", "product"],
      }),
    },
    later: {
      ...calls.scheduled,
      id: "call-later",
      title: "Quarterly planning",
      scheduledFor: nowMs + 4 * 24 * HOUR,
      ...place({
        conversation: "What we ship before December",
        circle: ["🧭", "Leadership", "leadership"],
      }),
    },
  } as unknown as Record<"live" | "soon" | "tomorrow" | "later", UpcomingCall>;
};

export const manyUpcomingCalls = (nowMs: number) => {
  const calls = callStateFixtures(nowMs);
  const fixtures = upcomingFixtures(nowMs);

  const more = [
    {
      ...calls.live,
      id: "call-live-design",
      title: "Empty states crit",
      presentCount: 1,
      startedAt: nowMs - 6 * MINUTE,
      ...place({ conversation: "Onboarding empty states", circle: ["🎨", "Design", "design"] }),
    },
    {
      ...calls.scheduled,
      id: "call-handover",
      title: "Support handover",
      scheduledFor: nowMs + 3 * HOUR,
      durationMinutes: 15,
      ...place({ conversation: "Weekend support rota", circle: ["🛟", "Support", "support"] }),
    },
    {
      ...calls.scheduled,
      id: "call-long",
      title: "Rollout go/no-go for the onboarding checklist and the importer retry plan",
      scheduledFor: nowMs + 2 * 24 * HOUR,
      durationMinutes: 90,
      ...place({
        conversation: "Summer planning: sequencing search, mentions, and notifications",
        circle: ["🧭", "Leadership and strategy", "leadership"],
      }),
    },
    {
      ...calls.scheduled,
      id: "call-untitled",
      title: null,
      scheduledFor: nowMs + 6 * 24 * HOUR,
      durationMinutes: 45,
      ...place({ conversation: "Pricing test recap", circle: ["📈", "Growth", "growth"] }),
    },
  ] as unknown as readonly UpcomingCall[];

  return [fixtures.later, fixtures.tomorrow, fixtures.live, fixtures.soon, ...more];
};

interface UpcomingPairFixtureOptions {
  readonly nowMs: number;
  readonly startsInMs: number;
  readonly title?: string | null;
}

export const upcomingPairFixture = ({
  nowMs,
  startsInMs,
  title = null,
}: UpcomingPairFixtureOptions) =>
  ({
    ...callStateFixtures(nowMs).scheduled,
    id: "call-pair",
    title,
    teamId: null,
    postId: null,
    createdById: STORY_VIEWER_MEMBER_ID,
    dmMemberAId: "member-sam",
    dmMemberBId: STORY_VIEWER_MEMBER_ID,
    scheduledFor: nowMs + startsInMs,
    durationMinutes: 30,
    participants: [
      callParticipantFixture({ firstName: "Sam", invitedAt: nowMs, firstJoinedAt: null }),
      callParticipantFixture({
        firstName: "Ada",
        memberId: STORY_VIEWER_MEMBER_ID,
        firstJoinedAt: null,
      }),
    ],
  }) as unknown as UpcomingCallRow;

const SHARED_CIRCLE = ["🤝", "Sync partnership", "sync-partnership"] as const;

const UPCOMING_SHARED_CIRCLE_ID = `team-${SHARED_CIRCLE[2]}`;

export const upcomingMirrorFixtures = (nowMs: number) => {
  const mirrors = mirrorStateFixtures(nowMs);

  return {
    live: {
      ...mirrors.live,
      teamId: UPCOMING_SHARED_CIRCLE_ID,
      ...place({ conversation: "Pricing for the sync tier", circle: SHARED_CIRCLE }),
    },
    soon: {
      ...mirrors.scheduled_joinable,
      teamId: UPCOMING_SHARED_CIRCLE_ID,
      title: "Replication lag walkthrough",
      scheduledFor: nowMs + 12 * MINUTE,
      ...place({ conversation: "Replication lag on large tables", circle: SHARED_CIRCLE }),
    },
    later: {
      ...mirrors.scheduled,
      teamId: UPCOMING_SHARED_CIRCLE_ID,
      scheduledFor: nowMs + 2 * 24 * HOUR,
      ...place({ conversation: "Q4 roadmap with Rocicorp", circle: SHARED_CIRCLE }),
    },
  } as unknown as Record<"live" | "soon" | "later", UpcomingMirror>;
};

export const upcomingSharedCircle = (hostStatus: ConnectPeerStatus) => ({
  id: UPCOMING_SHARED_CIRCLE_ID,
  connectPeer: mirrorConnectionFixture(hostStatus),
});
