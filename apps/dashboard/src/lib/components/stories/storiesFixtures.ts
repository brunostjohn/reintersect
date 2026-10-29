// i18n-ignore-file: storybook fixtures standing in for stories, people and the brief
import type { StoryPhase } from "@reintersect/effect/schema";
import type { StoryPageRow, StoryWaitingPersonRow } from "@reintersect/zero";
import { STORY_PHASE_RANK, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import {
  storyChipView,
  storyOutsidePeople,
  storyRowFaceView,
} from "$lib/components/stories/list/storyRows";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const STORY_NOW = Date.now();

export const STORY_VIEWER_ID = STORY_ZERO_SESSION.memberId;

interface StoryRowFixture extends Partial<Omit<StoryPageRow, "id" | "phase">> {
  readonly id: string;
  readonly phase?: StoryPhase;
}

export const storyRow = ({ id, phase = "discussing", ...overrides }: StoryRowFixture) =>
  ({
    id,
    organizationId: STORY_ZERO_SESSION.orgId,
    audienceKind: "workspace",
    audienceTeamId: null,
    audiencePairAId: null,
    audiencePairBId: null,
    audienceAgentConversationId: null,
    audienceMemberId: null,
    emoji: null,
    title: "",
    titleSource: "machine",
    phase,
    phaseRank: STORY_PHASE_RANK[phase],
    phaseSource: "machine",
    phaseChangedAt: STORY_NOW - 2 * DAY_MS,
    waitingOnMemberIds: [],
    waitingOnPersonIds: [],
    waitingOnProbablePersonIds: [],
    waitingOnLabel: null,
    participantMemberIds: [],
    whereStands: null,
    whereStandsSources: null,
    startedAt: STORY_NOW - 30 * DAY_MS,
    lastActivityAt: STORY_NOW - HOUR_MS,
    createdByKind: "agent",
    createdByMemberId: null,
    dismissedAt: null,
    dismissedByMemberId: null,
    archivedAt: null,
    mergedIntoStoryId: null,
    updateRequestedAt: null,
    readThroughAt: null,
    composeState: null,
    composePrompt: null,
    composeFailure: null,
    composeRequestedByMemberId: null,
    createdAt: STORY_NOW - 30 * DAY_MS,
    updatedAt: STORY_NOW - HOUR_MS,
    phaseChanges: [],
    memberReads: undefined,
    revisions: [],
    ...overrides,
  }) satisfies StoryPageRow;

export const STORY_PEOPLE = [
  { id: "member-grace", firstName: "Grace", lastName: "Hopper" },
  { id: "member-kai", firstName: "Kai", lastName: "Tanaka" },
  { id: "member-mira", firstName: "Mira", lastName: "Patel" },
  { id: "member-theo", firstName: "Theo", lastName: "Okafor" },
  { id: "member-ada", firstName: "Ada", lastName: "Byrne" },
  { id: "member-noor", firstName: "Noor", lastName: "Haddad" },
] as const;

export const storyPerson = (memberId: string) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(STORY_PEOPLE, ({ id }) => id === memberId),
      ({ id, firstName, lastName }) => ({
        id,
        organizationId: STORY_ZERO_SESSION.orgId,
        deactivated: false,
        user: {
          id: `user-${id}`,
          name: `${firstName} ${lastName}`,
          firstName,
          lastName,
          image: null,
          imageTransformedAt: null,
        },
        presence: undefined,
      }),
    ),
  );

export const STORY_OUTSIDE_PEOPLE = [
  { id: "person-dana", name: "Dana Whitfield" },
  { id: "person-sam", name: "Sam Lee" },
  { id: "person-priya", name: "Priya Raman" },
] as const;

export const storyOutsideRow = (personId: string) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(STORY_OUTSIDE_PEOPLE, ({ id }) => id === personId),
      ({ id, name }) =>
        ({
          id,
          organizationId: STORY_ZERO_SESSION.orgId,
          kind: "external",
          memberId: null,
          name,
          normalizedName: name.toLowerCase(),
          email: null,
          domain: null,
          mergedIntoId: null,
          createdById: null,
          createdAt: STORY_NOW - 30 * DAY_MS,
          updatedAt: STORY_NOW - DAY_MS,
          member: undefined,
        }) satisfies StoryWaitingPersonRow,
    ),
  );

const outsideNameOf = (personId: string) =>
  Option.map(Option.fromNullable(storyOutsideRow(personId)), ({ name }) => name);

export const storyOutside = (row: StoryPageRow) =>
  storyOutsidePeople({ row, nameOf: outsideNameOf });

export const storyChip = (row: StoryPageRow, firstName?: string) =>
  storyChipView({
    row,
    viewerId: STORY_VIEWER_ID,
    firstName: Option.fromNullable(firstName),
    outside: storyOutside(row),
  });

export const storyFaces = (row: StoryPageRow) =>
  storyRowFaceView({
    participantMemberIds: row.participantMemberIds,
    outside: storyOutside(row),
    viewerId: STORY_VIEWER_ID,
    faceUserOf: (memberId) => storyPerson(memberId)?.user,
  });

export const MOBILE_STORY = storyRow({
  id: "story-mobile",
  emoji: "📱",
  title: "Mobile app",
  phase: "waiting",
  waitingOnMemberIds: ["member-grace"],
  participantMemberIds: ["member-grace", STORY_VIEWER_ID, "member-kai"],
  whereStands:
    "Waiting on Grace's review of the onboarding screens before Friday's TestFlight build.",
  lastActivityAt: STORY_NOW - 20 * MINUTE_MS,
});

export const ONBOARDING_STORY = storyRow({
  id: "story-onboarding",
  emoji: "🧭",
  title: "Onboarding",
  titleSource: "person",
  phase: "waiting",
  phaseSource: "person",
  waitingOnMemberIds: [STORY_VIEWER_ID],
  participantMemberIds: [STORY_VIEWER_ID, "member-mira"],
  whereStands: "Both welcome flows are built. The team needs your pick before the copy goes out.",
  lastActivityAt: STORY_NOW - 2 * HOUR_MS,
});

export const FUNDRAISING_STORY = storyRow({
  id: "story-fundraising",
  emoji: "📈",
  title: "Seed extension",
  phase: "waiting",
  waitingOnMemberIds: ["member-kai", "member-mira", "member-theo", "member-ada", "member-noor"],
  participantMemberIds: [
    "member-kai",
    "member-mira",
    STORY_VIEWER_ID,
    "member-theo",
    "member-ada",
    "member-noor",
  ],
  whereStands: "Five partners still need to confirm their diligence calls for next week.",
  lastActivityAt: STORY_NOW - 5 * HOUR_MS,
});

export const VENDOR_STORY = storyRow({
  id: "story-vendor",
  emoji: "🧾",
  title: "SOC 2 audit",
  phase: "waiting",
  waitingOnLabel: "the auditor",
  whereStands: "The evidence pack went out on Monday. The auditor hasn't replied yet.",
  lastActivityAt: STORY_NOW - 3 * DAY_MS,
});

export const PARTNER_STORY = storyRow({
  id: "story-partner",
  emoji: "🤝",
  title: "Acme renewal",
  phase: "waiting",
  waitingOnPersonIds: ["person-dana", "person-sam"],
  waitingOnProbablePersonIds: ["person-sam"],
  participantMemberIds: ["member-kai", STORY_VIEWER_ID],
  whereStands:
    "Dana is getting procurement to sign off on the annual plan. The revised seat count is still out.",
  lastActivityAt: STORY_NOW - 30 * MINUTE_MS,
});

export const PROBABLE_PARTNER_STORY = storyRow({
  id: "story-redlines",
  emoji: "📝",
  title: "Contract redlines",
  phase: "waiting",
  waitingOnPersonIds: ["person-priya"],
  waitingOnProbablePersonIds: ["person-priya"],
  whereStands: "The redlined contract went back on Friday. Their counsel hasn't replied.",
  lastActivityAt: STORY_NOW - 2 * DAY_MS,
});

export const MIXED_WAITING_STORY = storyRow({
  id: "story-launch-partners",
  emoji: "📣",
  title: "Launch partners",
  phase: "waiting",
  waitingOnMemberIds: ["member-grace"],
  waitingOnPersonIds: ["person-dana"],
  participantMemberIds: ["member-grace", "member-mira"],
  whereStands: "Grace is finishing the partner page. Dana still has to approve the joint quote.",
  lastActivityAt: STORY_NOW - 4 * HOUR_MS,
});

export const OUTSIDE_STORIES = [PARTNER_STORY, PROBABLE_PARTNER_STORY, MIXED_WAITING_STORY];

export const PRICING_STORY = storyRow({
  id: "story-pricing",
  emoji: "💳",
  title: "Pricing v2",
  phase: "doing",
  participantMemberIds: ["member-mira", "member-theo"],
  whereStands: "Annual plans ship Monday. Checkout copy is being rewritten this week.",
  lastActivityAt: STORY_NOW - 40 * MINUTE_MS,
});

export const SSO_STORY = storyRow({
  id: "story-sso",
  emoji: "🔐",
  title: "SSO for enterprise",
  phase: "discussing",
  participantMemberIds: ["member-kai"],
  whereStands: "Okta works in staging. Azure AD still fails on group sync.",
  lastActivityAt: STORY_NOW - 3 * HOUR_MS,
});

export const RETENTION_STORY = storyRow({
  id: "story-retention",
  emoji: "🗂️",
  title: "Data retention policy",
  titleSource: "person",
  phase: "discussing",
  whereStands: "Legal wants 90 days for chat. Engineering is checking what that costs in storage.",
  lastActivityAt: STORY_NOW - DAY_MS,
});

export const LONG_TITLE_STORY = storyRow({
  id: "story-long",
  emoji: "🛰️",
  title:
    "Moving the realtime sync service off the legacy cluster without dropping any customer connections during the cutover window",
  phase: "discussing",
  whereStands:
    "The dry run held 40,000 sockets for an hour, and the remaining risk is the reconnect storm when the old load balancer drains, which the team wants to rehearse twice more.",
  lastActivityAt: STORY_NOW - 6 * HOUR_MS,
});

export const UNTITLED_STORY = storyRow({
  id: "story-untitled",
  title: "",
  phase: "discussing",
  createdByKind: "person",
  createdByMemberId: STORY_VIEWER_ID,
  lastActivityAt: STORY_NOW - 5 * MINUTE_MS,
});

export const EVALS_STORY = storyRow({
  id: "story-evals",
  emoji: "🧪",
  title: "Eval harness",
  phase: "quiet",
  whereStands: "Nobody has touched the judge prompts in two weeks.",
  lastActivityAt: STORY_NOW - 14 * DAY_MS,
});

export const LAUNCH_STORY = storyRow({
  id: "story-launch",
  emoji: "🚀",
  title: "Launch week",
  phase: "done",
  phaseSource: "person",
  whereStands: "Launched on Tuesday. The recap is in the announcements circle.",
  lastActivityAt: STORY_NOW - 9 * DAY_MS,
});

export const DISMISSED_STORY = storyRow({
  id: "story-dismissed",
  emoji: "🍕",
  title: "Team lunch spots",
  phase: "quiet",
  whereStands: "A running list of places near the office.",
  dismissedAt: STORY_NOW - 4 * DAY_MS,
  dismissedByMemberId: STORY_VIEWER_ID,
  lastActivityAt: STORY_NOW - 20 * DAY_MS,
});

export const POPULATED_STORIES = [
  MOBILE_STORY,
  ONBOARDING_STORY,
  FUNDRAISING_STORY,
  VENDOR_STORY,
  PRICING_STORY,
  SSO_STORY,
  RETENTION_STORY,
  LONG_TITLE_STORY,
  UNTITLED_STORY,
  EVALS_STORY,
  LAUNCH_STORY,
  DISMISSED_STORY,
];

const MANY_PHASES: ReadonlyArray<StoryPhase> = ["waiting", "doing", "discussing", "quiet", "done"];

const MANY_EMOJI = ["📦", "🧩", "🛠️", "📣", "🧠", "🌱", "🎯", "🔁"];

const MANY_PEOPLE = Array.map(STORY_PEOPLE, ({ id }) => id);

const manyParticipants = (index: number) => {
  const turn = index % MANY_PEOPLE.length;

  return Array.take(
    [...Array.drop(MANY_PEOPLE, turn), ...Array.take(MANY_PEOPLE, turn)],
    (index % 4) + 1,
  );
};

const manyStories = (count: number) =>
  Array.makeBy(count, (index) => {
    const phase = MANY_PHASES[index % MANY_PHASES.length] ?? "discussing";
    const participantMemberIds = manyParticipants(index);

    return storyRow({
      id: `story-many-${index}`,
      emoji: MANY_EMOJI[index % MANY_EMOJI.length] ?? null,
      title: `Workstream ${index + 1}`,
      phase,
      waitingOnMemberIds: phase === "waiting" ? Array.take(participantMemberIds, 1) : [],
      participantMemberIds,
      whereStands: "The next step is written down and has an owner.",
      lastActivityAt: STORY_NOW - index * HOUR_MS,
    });
  });

export const MANY_STORIES = manyStories(200);

export const FIVE_HUNDRED_STORIES = manyStories(500);

export const STORY_LEADERSHIP_GATE = StoryGateSchema.make("circle:team-leadership");

export const STORY_GRACE_GATE = StoryGateSchema.make(`pair:member-grace:${STORY_VIEWER_ID}`);

export const STORY_GATE_CIRCLES: Readonly<Record<string, unknown>> = {
  "team-leadership": { id: "team-leadership", emoji: "🧭", name: "Leadership", slug: "leadership" },
};

export const STORY_BRIEF_SENTENCES = [
  {
    section: "direction" as const,
    text: "Most of the work is lining up behind Friday's TestFlight build of the mobile app, with onboarding and Pricing v2 both shaped around it.",
    storyIds: [MOBILE_STORY.id, ONBOARDING_STORY.id, PRICING_STORY.id],
    sources: [
      { kind: "story" as const, id: MOBILE_STORY.id },
      { kind: "story" as const, id: ONBOARDING_STORY.id },
      { kind: "story" as const, id: PRICING_STORY.id },
    ],
    gates: [],
    accessGates: [],
  },
  {
    section: "converging" as const,
    text: "Annual plans for Pricing v2 are settling into the launch, now that the team agreed on two months free.",
    storyIds: [PRICING_STORY.id],
    sources: [
      { kind: "decision" as const, id: "decision-annual-plans" },
      { kind: "call" as const, id: "call-pricing-sync" },
    ],
    gates: [],
    accessGates: [],
  },
  {
    section: "waiting" as const,
    text: "The mobile app build is waiting on Grace's review of the onboarding screens.",
    storyIds: [MOBILE_STORY.id],
    sources: [
      { kind: "story" as const, id: MOBILE_STORY.id },
      { kind: "conversation" as const, id: "post-onboarding-review" },
    ],
    gates: [],
    accessGates: [],
  },
  {
    section: "next" as const,
    text: "Onboarding picks its welcome flow once the two versions are compared side by side.",
    storyIds: [ONBOARDING_STORY.id],
    sources: [{ kind: "agentChat" as const, id: "chat-welcome-flows" }],
    gates: [],
    accessGates: [],
  },
];

export const STORY_BRIEF_GATED_SENTENCES = [
  ...Array.take(STORY_BRIEF_SENTENCES, 2),
  {
    section: "converging" as const,
    text: "The seed extension and Pricing v2 are converging on the same annual numbers for the board deck.",
    storyIds: [FUNDRAISING_STORY.id, PRICING_STORY.id],
    sources: [
      { kind: "story" as const, id: FUNDRAISING_STORY.id },
      { kind: "story" as const, id: PRICING_STORY.id },
    ],
    gates: [STORY_LEADERSHIP_GATE],
    accessGates: [STORY_LEADERSHIP_GATE],
  },
  {
    section: "waiting" as const,
    text: "Five partners still owe diligence calls, which holds the seed extension until next week.",
    storyIds: [FUNDRAISING_STORY.id],
    sources: [{ kind: "story" as const, id: FUNDRAISING_STORY.id }],
    gates: [STORY_LEADERSHIP_GATE],
    accessGates: [STORY_LEADERSHIP_GATE],
  },
  {
    section: "waiting" as const,
    text: "The SOC 2 audit evidence is out and Grace is the one chasing the auditor for a reply.",
    storyIds: [VENDOR_STORY.id],
    sources: [{ kind: "story" as const, id: VENDOR_STORY.id }],
    gates: [STORY_GRACE_GATE, STORY_LEADERSHIP_GATE],
    accessGates: [STORY_GRACE_GATE, STORY_LEADERSHIP_GATE],
  },
];

export const storyBrief = (sentences: ReadonlyArray<unknown> = STORY_BRIEF_SENTENCES) => ({
  id: "brief-story",
  organizationId: STORY_ZERO_SESSION.orgId,
  memberId: STORY_VIEWER_ID,
  signatureKey: "signature-story",
  windowEndedAt: STORY_NOW - HOUR_MS,
  status: "ready",
  sentences,
  generatedAt: STORY_NOW - HOUR_MS,
  createdAt: STORY_NOW - HOUR_MS,
  updatedAt: STORY_NOW - HOUR_MS,
});

const DESIGN_TEAM = { id: "team-design", emoji: "🎨", name: "Design", slug: "design" };

const GROWTH_TEAM = { id: "team-growth", emoji: "📊", name: "Growth", slug: "growth" };

export const STORY_SOURCE_READS: Readonly<Record<string, unknown>> = {
  "posts.reference:post-onboarding-review": {
    id: "post-onboarding-review",
    title: null,
    aiGeneratedTitle: "Onboarding screens review",
    team: DESIGN_TEAM,
  },
  "citations.citedSource:decision-annual-plans": {
    id: "post-annual-plans",
    title: null,
    aiGeneratedTitle: "Annual plans",
    team: GROWTH_TEAM,
    decisions: { id: "decision-annual-plans", titleText: "Offer annual plans at two months free" },
  },
  "calls.reference:call-pricing-sync": {
    id: "call-pricing-sync",
    title: "Pricing sync",
    post: { id: "post-annual-plans", title: null, aiGeneratedTitle: "Annual plans" },
    team: GROWTH_TEAM,
  },
  "ai.conversation:chat-welcome-flows": {
    id: "chat-welcome-flows",
    title: "Compare the two welcome flows",
    conversationType: "reintersect",
  },
};
