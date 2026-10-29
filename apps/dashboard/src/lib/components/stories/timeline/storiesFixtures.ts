// i18n-ignore-file: story fixture content standing in for a workspace's stories
import type { StoryMomentKind, StoryPhase } from "@reintersect/effect/schema";
import type { StoryPageRow, StorySourceRow } from "@reintersect/zero";
import type { ViewStoryState } from "$lib/components/circleChat/board/viewStoryState";
import type { TimelineMomentsRange } from "./types";
import { STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { Array, Option, Order, Schema } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";
import { storyListView } from "$lib/components/circleChat/board/viewStoryState";
import { timelineMomentReference } from "./timelineMomentFixtures";
import { storyMoments } from "./timelineMomentReads.svelte";
import { TIMELINE_DAY_MS } from "./timelineScale";

export const TIMELINE_STORY_NOW = new Date(2026, 9, 24, 12).getTime();

const ORGANIZATION_ID = "organization-story";

const daysAgo = (days: number) => TIMELINE_STORY_NOW - days * TIMELINE_DAY_MS;

interface PhaseStep {
  readonly phase: StoryPhase;
  readonly daysAgo: number;
}

interface MomentStep {
  readonly kind: StoryMomentKind;
  readonly daysAgo: number;
  readonly title?: string;
}

interface TimelineStorySpec {
  readonly id: string;
  readonly emoji: string | null;
  readonly title: string;
  readonly titleSource?: "machine" | "person";
  readonly phase: StoryPhase;
  readonly startedDaysAgo: number;
  readonly lastActivityDaysAgo: number;
  readonly steps?: ReadonlyArray<PhaseStep>;
  readonly waitingOnLabel?: string;
  readonly whereStands?: string;
  readonly moments?: ReadonlyArray<MomentStep>;
  readonly sourceCount?: number;
}

const SOURCE_KIND_FOR_MOMENT = {
  decision: "decision",
  agreed: "conversation",
  call: "call",
} as const satisfies Record<StoryMomentKind, string>;

interface SourceRowOptions {
  readonly storyId: string;
  readonly id: string;
  readonly at: number;
  readonly moment?: StoryMomentKind;
  readonly title?: string;
}

const sourceRow = ({ storyId, id, at, moment, title }: SourceRowOptions) =>
  ({
    id,
    storyId,
    organizationId: ORGANIZATION_ID,
    kind: moment === undefined ? "conversation" : SOURCE_KIND_FOR_MOMENT[moment],
    sourceKey: `${storyId}:${id}`,
    postId: moment === undefined ? null : `${id}-post`,
    callId: moment === "call" ? `${id}-call` : null,
    decisionId: moment === "decision" ? `${id}-decision` : null,
    agentConversationId: null,
    codingSessionId: null,
    dmMemberAId: null,
    dmMemberBId: null,
    dmFirstMessageId: null,
    dmLastMessageId: null,
    gateKind: "story",
    gateKey: "story",
    gateTeamId: null,
    gateAgentConversationId: null,
    gatePairAId: null,
    gatePairBId: null,
    gateMemberId: null,
    assignedBy: "machine",
    assignedRule: "similar",
    assignedByMemberId: null,
    score: null,
    state: "active",
    stateChangedAt: null,
    stateChangedByMemberId: null,
    occurredAt: at,
    lastActivityAt: at,
    momentKind: moment ?? null,
    momentTitle: title ?? null,
    evidenceAt: null,
    createdAt: at,
    updatedAt: at,
  }) satisfies StorySourceRow;

export const timelineStory = (spec: TimelineStorySpec) => {
  const steps = spec.steps ?? [];
  const startedAt = daysAgo(spec.startedDaysAgo);
  const changes = Array.map(steps, (step, index) => ({
    id: `${spec.id}-change-${index}`,
    storyId: spec.id,
    phase: step.phase,
    fromPhase: index === 0 ? ("discussing" as const) : steps[index - 1].phase,
    source: "machine" as const,
    memberId: null,
    why: null,
    evidence: null,
    at: daysAgo(step.daysAgo),
    createdAt: daysAgo(step.daysAgo),
  }));
  const phaseChangedAt = Option.match(Array.last(changes), {
    onNone: () => startedAt,
    onSome: (change) => change.at,
  });

  return {
    id: spec.id,
    organizationId: ORGANIZATION_ID,
    audienceKind: "workspace",
    audienceTeamId: null,
    audiencePairAId: null,
    audiencePairBId: null,
    audienceAgentConversationId: null,
    audienceMemberId: null,
    emoji: spec.emoji,
    title: spec.title,
    titleSource: spec.titleSource ?? "machine",
    phase: spec.phase,
    phaseRank: STORY_PHASE_RANK[spec.phase],
    phaseSource: "machine",
    phaseChangedAt,
    waitingOnMemberIds: [],
    waitingOnPersonIds: [],
    waitingOnProbablePersonIds: [],
    waitingOnLabel: spec.waitingOnLabel ?? null,
    participantMemberIds: [],
    whereStands: spec.whereStands ?? null,
    whereStandsSources: null,
    startedAt,
    lastActivityAt: daysAgo(spec.lastActivityDaysAgo),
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
    createdAt: startedAt,
    updatedAt: daysAgo(spec.lastActivityDaysAgo),
    phaseChanges: Array.reverse(changes),
    memberReads: undefined,
    revisions: [],
  } satisfies StoryPageRow;
};

export const TIMELINE_STORY_SPECS: ReadonlyArray<TimelineStorySpec> = [
  {
    id: "story-mobile",
    emoji: "📱",
    title: "Mobile app v3",
    phase: "doing",
    startedDaysAgo: 62,
    lastActivityDaysAgo: 0.2,
    steps: [
      { phase: "waiting", daysAgo: 40 },
      { phase: "doing", daysAgo: 21 },
    ],
    whereStands: "Ana is finishing offline sync, and the TestFlight build goes out Thursday.",
    moments: [
      { kind: "decision", daysAgo: 38, title: "Offline sync ships before push" },
      { kind: "decision", daysAgo: 21.3, title: "Weekly TestFlight builds" },
      { kind: "call", daysAgo: 21.25, title: "Release planning" },
      { kind: "call", daysAgo: 21.2 },
      { kind: "agreed", daysAgo: 21.15, title: "No tablet layout in v3" },
      { kind: "call", daysAgo: 3, title: "QA walkthrough with Ana" },
    ],
    sourceCount: 27,
  },
  {
    id: "story-pricing",
    emoji: "💸",
    title: "Pricing page refresh",
    phase: "waiting",
    startedDaysAgo: 30,
    lastActivityDaysAgo: 1,
    steps: [{ phase: "waiting", daysAgo: 6 }],
    waitingOnLabel: "Grace",
    whereStands: "The new tiers are agreed. Grace is checking the annual discount with finance.",
    moments: [
      { kind: "agreed", daysAgo: 12, title: "Three tiers, no free plan" },
      { kind: "call", daysAgo: 6, title: "Finance check-in" },
    ],
    sourceCount: 9,
  },
  {
    id: "story-hiring",
    emoji: "🤝",
    title: "Hiring a design lead for the mobile and web teams before the January planning cycle",
    phase: "waiting",
    startedDaysAgo: 45,
    lastActivityDaysAgo: 2,
    steps: [{ phase: "waiting", daysAgo: 10 }],
    waitingOnLabel: "the recruiter",
    sourceCount: 14,
  },
  {
    id: "story-billing",
    emoji: "🛠️",
    title: "Billing migration",
    phase: "doing",
    startedDaysAgo: 14,
    lastActivityDaysAgo: 0.5,
    steps: [{ phase: "doing", daysAgo: 7 }],
    whereStands: "Invoices move to the new provider on the 1st. Old cards are being re-verified.",
    moments: [
      { kind: "decision", daysAgo: 2.5, title: "Move invoices on the 1st" },
      { kind: "call", daysAgo: 1, title: "Provider kickoff" },
    ],
    sourceCount: 6,
  },
  {
    id: "story-roadmap",
    emoji: "🧭",
    title: "Q4 roadmap",
    phase: "doing",
    startedDaysAgo: 200,
    lastActivityDaysAgo: 4,
    steps: [
      { phase: "waiting", daysAgo: 150 },
      { phase: "doing", daysAgo: 90 },
    ],
    moments: [
      { kind: "decision", daysAgo: 160, title: "Mobile first in Q4" },
      { kind: "decision", daysAgo: 95, title: "Desktop beta waits until January" },
    ],
    sourceCount: 33,
  },
  {
    id: "story-sso",
    emoji: "🔐",
    title: "SSO for enterprise",
    titleSource: "person",
    phase: "discussing",
    startedDaysAgo: 9,
    lastActivityDaysAgo: 0.8,
    moments: [{ kind: "call", daysAgo: 4 }],
    sourceCount: 4,
  },
  {
    id: "story-untitled",
    emoji: null,
    title: "",
    phase: "discussing",
    startedDaysAgo: 2,
    lastActivityDaysAgo: 1.5,
    sourceCount: 1,
  },
  {
    id: "story-soc2",
    emoji: "🧾",
    title: "SOC 2 audit",
    phase: "discussing",
    startedDaysAgo: 0.05,
    lastActivityDaysAgo: 0.05,
    sourceCount: 1,
  },
  {
    id: "story-evals",
    emoji: "🧪",
    title: "Eval harness",
    phase: "quiet",
    startedDaysAgo: 120,
    lastActivityDaysAgo: 46,
    steps: [
      { phase: "doing", daysAgo: 100 },
      { phase: "quiet", daysAgo: 45 },
    ],
    sourceCount: 0,
  },
  {
    id: "story-launch",
    emoji: "🚀",
    title: "Launch week",
    phase: "done",
    startedDaysAgo: 75,
    lastActivityDaysAgo: 17,
    steps: [
      { phase: "doing", daysAgo: 50 },
      { phase: "done", daysAgo: 18 },
    ],
    moments: [
      { kind: "decision", daysAgo: 55, title: "Launch on a Tuesday" },
      { kind: "agreed", daysAgo: 49, title: "Press embargo until 9am" },
      { kind: "decision", daysAgo: 19, title: "Ship without the referral page" },
    ],
    sourceCount: 61,
  },
  {
    id: "story-onboarding",
    emoji: "🧩",
    title: "Onboarding checklist",
    phase: "quiet",
    startedDaysAgo: 34,
    lastActivityDaysAgo: 9,
    steps: [{ phase: "quiet", daysAgo: 8 }],
    whereStands: "Nobody has picked this up since the checklist draft went round.",
    moments: [{ kind: "agreed", daysAgo: 13, title: "Five steps, not eight" }],
    sourceCount: 5,
  },
];

export const TIMELINE_STORIES = Array.map(TIMELINE_STORY_SPECS, timelineStory);

export const timelineStoryById = (id: string) =>
  Option.getOrThrow(Array.findFirst(TIMELINE_STORIES, (story) => story.id === id));

export const manyTimelineStories = (count: number) =>
  Array.makeBy(count, (index) => {
    const spec = TIMELINE_STORY_SPECS[index % TIMELINE_STORY_SPECS.length];
    const shift = Math.floor(index / TIMELINE_STORY_SPECS.length) * 3;

    return timelineStory({
      ...spec,
      id: `${spec.id}-${index}`,
      title: spec.title === "" ? "" : `${spec.title} ${index + 1}`,
      startedDaysAgo: spec.startedDaysAgo + shift,
      lastActivityDaysAgo: spec.lastActivityDaysAgo + shift,
    });
  });

const momentRows = (spec: TimelineStorySpec) =>
  Array.map(spec.moments ?? [], (moment, index) =>
    sourceRow({
      storyId: spec.id,
      id: `${spec.id}-moment-${index}`,
      at: daysAgo(moment.daysAgo),
      moment: moment.kind,
      title: moment.title,
    }),
  );

const SPEC_BY_STORY = new Map(Array.map(TIMELINE_STORY_SPECS, (spec) => [spec.id, spec] as const));

const specFor = (storyId: string) =>
  Option.fromNullable(SPEC_BY_STORY.get(storyId.replace(/-\d+$/, "")));

const TimelineArgs = Schema.Struct({
  storyId: Schema.optional(Schema.String),
  storyIds: Schema.optional(Schema.Array(Schema.String)),
  id: Schema.optional(Schema.String),
  q: Schema.optional(Schema.String),
  phase: Schema.optional(Schema.String),
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  start: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.optional(Schema.String) }))),
  from: Schema.optional(Schema.Number),
  to: Schema.optional(Schema.Number),
});

const decodeArgs = Schema.decodeUnknownOption(TimelineArgs);

const PAGE_ASCENDING = Order.combine(
  Order.combine(
    Order.mapInput(Order.number, (story: StoryPageRow) => story.phaseRank),
    Order.mapInput(Order.number, (story: StoryPageRow) => story.lastActivityAt),
  ),
  Order.mapInput(Order.string, (story: StoryPageRow) => story.id),
);

const storiesPage = (stories: ReadonlyArray<StoryPageRow>, args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const needle = options?.q?.toLocaleLowerCase();
  const phase = options?.phase;
  const matched = Array.filter(
    stories,
    (story) =>
      (phase === undefined || story.phase === phase) &&
      (needle === undefined || story.title.toLocaleLowerCase().includes(needle)),
  );
  const ordered = Array.sort(
    matched,
    options?.dir === "forward" ? PAGE_ASCENDING : Order.reverse(PAGE_ASCENDING),
  );
  const startId = options?.start?.id;
  const from = startId === undefined ? 0 : ordered.findIndex((story) => story.id === startId) + 1;

  return ordered.slice(from, from + (options?.limit ?? ordered.length));
};

const momentsIn = (storyId: string, args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const rows = Option.match(specFor(storyId), {
    onNone: () => [],
    onSome: (spec) =>
      Array.map(momentRows(spec), (row) => ({ ...row, id: `${storyId}-${row.id}`, storyId })),
  });

  return Array.filter(
    rows,
    (row) =>
      row.occurredAt >= (options?.from ?? Number.NEGATIVE_INFINITY) &&
      row.occurredAt <= (options?.to ?? Number.POSITIVE_INFINITY),
  );
};

export const timelineMomentsRow = (story: StoryPageRow, range: unknown) => ({
  ...story,
  sources: momentsIn(story.id, range),
});

const timelineMomentsFor = (stories: ReadonlyArray<StoryPageRow>, args: unknown) => {
  const storyIds = new Set(Option.getOrUndefined(decodeArgs(args))?.storyIds ?? []);

  return Array.filterMap(stories, (story) =>
    storyIds.has(story.id) ? Option.some(timelineMomentsRow(story, args)) : Option.none(),
  );
};

export const timelineRowMoments = (story: StoryPageRow, range: TimelineMomentsRange) =>
  storyMoments(timelineMomentsRow(story, range));

const sourcesFor = (args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const storyId = options?.storyId ?? "";
  const count = Option.match(specFor(storyId), {
    onNone: () => 0,
    onSome: (spec) => spec.sourceCount ?? 0,
  });

  const total = Math.min(count, options?.limit ?? count);

  return total === 0
    ? []
    : Array.makeBy(total, (index) =>
        sourceRow({ storyId, id: `${storyId}-source-${index}`, at: daysAgo(index + 1) }),
      );
};

export interface TimelineViewOptions {
  readonly queryName: string | undefined;
  readonly args: unknown;
  readonly stories: ReadonlyArray<StoryPageRow>;
  readonly pageState: ViewStoryState;
  readonly momentsState: ViewStoryState;
  readonly sourcesState: ViewStoryState;
}

export const timelineViewFor = ({
  queryName,
  args,
  stories,
  pageState,
  momentsState,
  sourcesState,
}: TimelineViewOptions) => {
  if (queryName === "stories.page") return storyListView(pageState, storiesPage(stories, args));
  if (queryName === "stories.timelineMoments") {
    return storyListView(momentsState, timelineMomentsFor(stories, args));
  }
  if (queryName === "stories.sources") return storyListView(sourcesState, sourcesFor(args));
  if (queryName === "stories.row") {
    const id = Option.getOrUndefined(decodeArgs(args))?.id;

    return { current: stories.find((story) => story.id === id), details: COMPLETE };
  }

  return Option.match(timelineMomentReference({ queryName, args }), {
    onNone: () => ({ current: [], details: COMPLETE }),
    onSome: (current) => ({ current, details: COMPLETE }),
  });
};
