// i18n-ignore-file: storybook fixtures for the real Home
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { StoryCircle, StoryPerson } from "./homeV2StoryCast";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import { homeStoryBrief } from "./homeV2StoryBrief";
import {
  ADA,
  AWAY_ENDED_AT,
  AWAY_STARTED_AT,
  BACKEND,
  HOUR,
  KAI,
  MAYA,
  MINUTE,
  MIRA,
  NOW,
  PARTNERS,
  PRODUCT,
  THEO,
} from "./homeV2StoryCast";
import { HOME_STORY_SOURCE_ROWS } from "./homeV2StorySources";

export type HomeStoryState =
  | "loading"
  | "error"
  | "empty"
  | "caughtUp"
  | "since"
  | "away"
  | "fallback"
  | "fallbackPlain"
  | "pending";

const AWAY_STATE = {
  memberId: KAI.id,
  lastActiveAt: AWAY_ENDED_AT,
  awayStartedAt: AWAY_STARTED_AT,
  awayEndedAt: AWAY_ENDED_AT,
  homeLookedAt: AWAY_ENDED_AT,
  homeSinceAt: AWAY_STARTED_AT,
  caughtUpAt: null,
};

const SINCE_STATE = {
  ...AWAY_STATE,
  awayStartedAt: null,
  awayEndedAt: null,
  homeSinceAt: NOW - 3 * HOUR,
};

interface CommentSpec {
  readonly id: string;
  readonly author: StoryPerson;
  readonly minutesAgo: number;
}

const comment = ({ id, author, minutesAgo }: CommentSpec) => ({
  id,
  createdAt: NOW - minutesAgo * MINUTE,
  author: { memberId: author.id },
});

const STATUS_CHANGES = [
  {
    id: "change-sdk",
    postId: "post-sdk",
    toPhase: "doing",
    createdAt: NOW - 40 * MINUTE,
    whyMessageId: null,
    actorMemberId: THEO.id,
    actorMember: THEO,
    card: {
      titleText: "SDK 0.9 release",
      phase: "doing",
      engaged: true,
      post: {
        comments: [
          comment({ id: "message-sdk-2", author: THEO, minutesAgo: 110 }),
          comment({ id: "message-sdk-1", author: MIRA, minutesAgo: 120 }),
        ],
      },
    },
    team: BACKEND,
  },
  {
    id: "change-pricing",
    postId: "post-pricing",
    toPhase: "decided",
    createdAt: NOW - 2 * HOUR,
    whyMessageId: null,
    actorMemberId: MAYA.id,
    actorMember: MAYA,
    card: {
      titleText: "Launch the pricing page on Thursday",
      phase: "decided",
      engaged: true,
      post: {
        comments: [
          comment({ id: "message-pricing-3", author: MAYA, minutesAgo: 130 }),
          comment({ id: "message-pricing-2", author: ADA, minutesAgo: 140 }),
          comment({ id: "message-pricing-1", author: THEO, minutesAgo: 150 }),
        ],
      },
    },
    team: PRODUCT,
  },
];

const AGENT_RUNS = [
  {
    id: "chat-imports",
    memberId: KAI.id,
    title: "Chunked Slack imports",
    ...turnStateFixture({ id: "chat-imports", updatedAt: NOW - 25 * MINUTE }),
    conversationType: "claudeCode",
    lastRespondedAt: NOW - 25 * MINUTE,
    events: [
      { id: "event-imports-reply", userMessage: null },
      { id: "event-imports-ask", userMessage: { authorId: MAYA.id } },
    ],
  },
];

const item = (overrides: Record<string, unknown>) => ({
  subjectKind: "conversation",
  tier: "worthKnowing",
  state: "new",
  titleByMachine: false,
  primaryVerb: null,
  target: null,
  newCount: 1,
  urgency: 0,
  reasonActor: null,
  card: null,
  circle: null,
  ...overrides,
});

const RIVER = [
  item({
    id: "river-deploys",
    subjectId: "post-deploys",
    postId: "post-deploys",
    reason: "inConversation",
    title: "Deploys stuck behind the migration lock",
    reasonAt: NOW - 12 * MINUTE,
    lastEventAt: NOW - 12 * MINUTE,
    circle: BACKEND,
    card: {
      titleText: "Deploys stuck behind the migration lock",
      phase: "discussing",
      engaged: true,
    },
    newCount: 4,
  }),
  item({
    id: "river-sdk",
    subjectId: "post-sdk",
    postId: "post-sdk",
    reason: "mentioned",
    title: "SDK 0.9 release and changelog",
    reasonAt: NOW - 40 * MINUTE,
    lastEventAt: NOW - 40 * MINUTE,
    reasonActor: THEO,
    circle: BACKEND,
    card: { titleText: "SDK 0.9 release and changelog", phase: "doing", engaged: true },
    state: "seen",
  }),
  item({
    id: "river-changelog",
    subjectKind: "agentChat",
    subjectId: "chat-changelog",
    reason: "agentDone",
    title: "October changelog draft",
    titleByMachine: true,
    reasonAt: NOW - 3 * HOUR,
    lastEventAt: NOW - 3 * HOUR,
    circle: PRODUCT,
    state: "seen",
  }),
];

interface AroundSpec {
  readonly circle: StoryCircle;
  readonly messages: number;
  readonly appConversations: ReadonlyArray<number>;
}

const team = ({ circle, messages, appConversations }: AroundSpec) => ({
  team: {
    ...circle,
    streamEntries: Array.from({ length: messages }, (_, index) => ({
      id: `${circle.id}-${index}`,
    })),
    appStreams: appConversations.map((count, stream) => ({
      id: `${circle.id}-app-${stream}`,
      conversations: Array.from({ length: count }, (_, index) => ({ id: `${stream}-${index}` })),
    })),
  },
});

const AROUND = [
  team({ circle: BACKEND, messages: 23, appConversations: [] }),
  team({ circle: PRODUCT, messages: 8, appConversations: [2] }),
  team({ circle: PARTNERS, messages: 0, appConversations: [] }),
];

const NEEDS_YOU = Array.from({ length: 4 }, (_, index) => ({ id: `needs-${index}` }));

const complete = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const LOADING: StoryZeroView = { current: undefined, details: UNKNOWN };

const FAILED: StoryZeroView = { current: undefined, details: ERRORED };

type Views = Readonly<Record<string, StoryZeroView>>;

const ready = (state: unknown, briefRow: unknown): Views => ({
  "home.state": complete(state),
  "home.brief": complete(briefRow),
  "home.sinceStatusChanges": complete(STATUS_CHANGES),
  "home.sinceAgentRuns": complete(AGENT_RUNS),
  "home.riverItems": complete(RIVER),
  "home.aroundCircles": complete(AROUND),
  "activity.openRequestCount": complete(NEEDS_YOU),
});

const EMPTY: Views = {
  "home.state": complete(SINCE_STATE),
  "home.brief": complete(undefined),
  "home.sinceStatusChanges": complete([]),
  "home.sinceAgentRuns": complete([]),
  "home.riverItems": complete([]),
  "home.aroundCircles": complete([]),
  "activity.openRequestCount": complete([]),
};

const CAUGHT_UP: Views = {
  ...ready(SINCE_STATE, undefined),
  "home.sinceStatusChanges": complete([]),
  "home.sinceAgentRuns": complete([]),
  "activity.openRequestCount": complete([]),
};

const STATES: Readonly<Record<HomeStoryState, Views>> = {
  loading: {},
  error: { ...EMPTY, "home.state": FAILED },
  empty: EMPTY,
  caughtUp: CAUGHT_UP,
  since: ready(SINCE_STATE, undefined),
  away: ready(AWAY_STATE, homeStoryBrief("ready")),
  fallback: ready(AWAY_STATE, homeStoryBrief("fallback")),
  fallbackPlain: ready(AWAY_STATE, homeStoryBrief("fallbackPlain")),
  pending: ready(AWAY_STATE, homeStoryBrief("pending")),
};

export const homeStoryView =
  (state: HomeStoryState) => (queryName: string | undefined, args: unknown) => {
    const name = queryName ?? "";
    const sourceRows = HOME_STORY_SOURCE_ROWS[name];

    return sourceRows === undefined ? (STATES[state][name] ?? LOADING) : complete(sourceRows(args));
  };
