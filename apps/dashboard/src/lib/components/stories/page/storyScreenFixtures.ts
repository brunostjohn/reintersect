// i18n-ignore-file: storybook fixtures standing in for a story, its document, history and reactions
import type { StoryPhase } from "@reintersect/effect/schema";
import type { StoryByIdResult, StoryPhaseChangeRow } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { StoryPresenceEntry } from "$lib/components/stories/presence/storyPresence";
import type { StoryReactionSource } from "./storyReactions";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option } from "effect";
import {
  HISTORY_ENTRIES,
  HISTORY_REGION,
  longHistoryEntries,
} from "$lib/components/stories/aside/storyHistoryFixtures";
import {
  STORY_NOW,
  STORY_PEOPLE,
  STORY_VIEWER_ID,
  storyRow,
} from "$lib/components/stories/storiesFixtures";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const SCREEN_STORY_ID = "story-mobile-launch";

export const SCREEN_CIRCLE_GATE = "circle:team-design";

export const SCREEN_WORKSPACE_NAME = "Acme";

export const SCREEN_GATE_LABEL = {
  kind: "circle" as const,
  label: "Design",
  people: [
    { id: "member-grace", name: "Grace Hopper", imageUrl: null },
    { id: "member-kai", name: "Kai Tanaka", imageUrl: null },
  ],
  peopleCount: 6,
};

export const SCREEN_VIEWER = { memberId: STORY_VIEWER_ID, name: "Sam Rivera", avatarUrl: null };

const [GRACE, KAI, MIRA, THEO, ADA] = STORY_PEOPLE;

interface ScreenStoryOptions {
  readonly phase?: StoryPhase;
  readonly waitingOnMemberIds?: ReadonlyArray<string>;
  readonly waitingOnPersonIds?: ReadonlyArray<string>;
  readonly waitingOnProbablePersonIds?: ReadonlyArray<string>;
  readonly participantMemberIds?: ReadonlyArray<string>;
  readonly phaseSource?: "machine" | "person";
  readonly whereStands?: string | null;
  readonly updateRequestedAt?: number | null;
}

export const screenStory = ({
  phase = "waiting",
  waitingOnMemberIds = [GRACE.id],
  waitingOnPersonIds = [],
  waitingOnProbablePersonIds = [],
  participantMemberIds = [GRACE.id, KAI.id, MIRA.id, THEO.id],
  phaseSource = "machine",
  whereStands = "Waiting on Grace's review of the onboarding screens before Friday's TestFlight build.",
  updateRequestedAt = null,
}: ScreenStoryOptions = {}) => {
  const {
    phaseChanges: _phaseChanges,
    memberReads: _memberReads,
    revisions: _revisions,
    ...row
  } = storyRow({
    id: SCREEN_STORY_ID,
    emoji: "📱",
    title: "Mobile app launch",
    phase,
    phaseSource,
    waitingOnMemberIds: [...waitingOnMemberIds],
    waitingOnPersonIds: [...waitingOnPersonIds],
    waitingOnProbablePersonIds: [...waitingOnProbablePersonIds],
    participantMemberIds: [...participantMemberIds],
    whereStands,
    updateRequestedAt,
  });

  return {
    ...row,
    state: {
      storyId: SCREEN_STORY_ID,
      docRevision: 14,
      lastEditedAt: STORY_NOW - 2 * HOUR_MS,
      lastEditedByMemberId: KAI.id,
      lastWrittenAt: STORY_NOW - 40 * MINUTE_MS,
      writingSince: null,
      updatedAt: STORY_NOW - 40 * MINUTE_MS,
    },
  } satisfies NonNullable<StoryByIdResult>;
};

const text = (value: string, gate?: string): JSONContent =>
  gate === undefined
    ? { type: "text", text: value }
    : { type: "text", text: value, marks: [{ type: STORY_GATE_MARK, attrs: { gate } }] };

const paragraph = (blockId: string, ...content: Array<JSONContent>): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

const region = (kind: "now" | "history", blockId: string): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind, blockId },
});

export const SCREEN_STORY_DOC: JSONContent = {
  type: "doc",
  content: [
    {
      type: STORY_NODE.title,
      attrs: { emoji: "📱" },
      content: [text("Mobile app launch")],
    },
    region("now", "region-now"),
    paragraph(
      "para-now-1",
      text("The iOS beta goes to the first 40 teams on Friday. "),
      text("Pricing stays at the founder rate until March,", SCREEN_CIRCLE_GATE),
      text(" and Android follows two weeks later."),
    ),
    paragraph(
      "para-now-2",
      text("Grace is reviewing the onboarding screens. Kai has the TestFlight build ready."),
    ),
    {
      type: STORY_NODE.privateSection,
      attrs: { blockId: "private-1", gate: SCREEN_CIRCLE_GATE },
      content: [
        paragraph(
          "para-private-1",
          text("Design wants one more pass on the empty states before anything ships."),
        ),
      ],
    },
    HISTORY_REGION,
    ...HISTORY_ENTRIES,
  ],
};

export const SCREEN_TITLE_ONLY_DOC: JSONContent = {
  type: "doc",
  content: [
    { type: STORY_NODE.title, attrs: { emoji: "📱" }, content: [text("Mobile app launch")] },
  ],
};

const SCREEN_NOW_BLOCKS = Array.take(SCREEN_STORY_DOC.content ?? [], 4);

export const SCREEN_TRAILING_EMPTY_DOC: JSONContent = {
  type: "doc",
  content: [...SCREEN_NOW_BLOCKS, paragraph("para-empty"), HISTORY_REGION, ...HISTORY_ENTRIES],
};

export const SCREEN_LIVE_END_DOC: JSONContent = {
  type: "doc",
  content: [
    ...SCREEN_NOW_BLOCKS,
    { type: STORY_NODE.live, attrs: { blockId: "live-conversations", kind: "conversations" } },
    { type: STORY_NODE.live, attrs: { blockId: "live-decisions", kind: "decisions" } },
    HISTORY_REGION,
    ...HISTORY_ENTRIES,
  ],
};

const LONG_SECTIONS = [
  {
    heading: "Beta",
    body: "The first forty teams get the iOS beta on Friday. Each team gets a short welcome note, a link to the feedback circle and a promise that their data stays in sync with the web app.",
  },
  {
    heading: "Onboarding",
    body: "Grace and Kai cut the onboarding to three steps. Permissions are asked for in context now, the sign-in choice moved above the fold, and the empty inbox gets a real illustration.",
  },
  {
    heading: "Offline mode",
    body: "Offline mode ships behind a setting under Storage, off by default. The cache holds 200 MB, which every supported phone handles now that iOS 17 is gone.",
  },
  {
    heading: "Android",
    body: "Android follows two weeks after iOS. Theo is porting the gesture tab bar and the share sheet, and the Play Store listing needs new screenshots.",
  },
  {
    heading: "Risks",
    body: "Push notifications slipped a sprint while the Zero client moved to the new store. If the store migration slips again, the beta goes out without push and the team turns it on for the second build.",
  },
];

const heading = (blockId: string, value: string): JSONContent => ({
  type: "heading",
  attrs: { blockId, level: 2 },
  content: [text(value)],
});

export const SCREEN_LONG_STORY_DOC: JSONContent = {
  type: "doc",
  content: [
    {
      type: STORY_NODE.title,
      attrs: { emoji: "📱" },
      content: [text("Mobile app launch")],
    },
    region("now", "region-now"),
    ...(SCREEN_STORY_DOC.content?.slice(2, 5) ?? []),
    ...Array.flatMap(LONG_SECTIONS, ({ heading: title, body }, index) => [
      heading(`heading-long-${index}`, title),
      paragraph(`para-long-${index}-a`, text(body)),
      paragraph(`para-long-${index}-b`, text(body)),
    ]),
    HISTORY_REGION,
    ...longHistoryEntries(24, 7),
    ...HISTORY_ENTRIES,
  ],
};

interface ScreenPhaseChangeOptions {
  readonly phase: StoryPhase;
  readonly ago: number;
  readonly memberId?: string | null;
}

export const screenPhaseChange = ({
  phase,
  ago,
  memberId = null,
}: ScreenPhaseChangeOptions): StoryPhaseChangeRow => ({
  id: `change-${phase}-${ago}`,
  storyId: SCREEN_STORY_ID,
  phase,
  fromPhase: null,
  source: memberId === null ? "machine" : "person",
  memberId,
  why:
    memberId === null
      ? "Grace said she'd look at the onboarding screens before the build goes out."
      : null,
  evidence: null,
  at: STORY_NOW - ago,
  createdAt: STORY_NOW - ago,
});

export const SCREEN_PHASE_CHANGES: ReadonlyArray<StoryPhaseChangeRow> = [
  screenPhaseChange({ phase: "waiting", ago: 2 * DAY_MS }),
  screenPhaseChange({ phase: "doing", ago: 6 * DAY_MS, memberId: KAI.id }),
  screenPhaseChange({ phase: "discussing", ago: 21 * DAY_MS }),
];

interface ScreenReactionOptions {
  readonly emoji: string;
  readonly memberId: string;
  readonly anchorKey?: string;
}

const reaction = ({
  emoji,
  memberId,
  anchorKey = "story",
}: ScreenReactionOptions): StoryReactionSource => ({
  id: `reaction-${emoji}-${memberId}-${anchorKey}`,
  memberId,
  emoji,
  anchorKey,
  member: {
    id: memberId,
    user: Option.match(
      Array.findFirst(STORY_PEOPLE, ({ id }) => id === memberId),
      {
        onNone: () => ({ id: `user-${memberId}`, name: "Sam Rivera", firstName: "Sam" }),
        onSome: ({ firstName, lastName }) => ({
          id: `user-${memberId}`,
          name: `${firstName} ${lastName}`,
          firstName,
          lastName,
        }),
      },
    ),
  },
});

export const SCREEN_ORPHANED_KEY = "para-gone:orphaned";

export const SCREEN_REACTIONS = [
  reaction({ emoji: "🎉", memberId: GRACE.id }),
  reaction({ emoji: "🎉", memberId: KAI.id }),
  reaction({ emoji: "👀", memberId: STORY_VIEWER_ID }),
  reaction({ emoji: "🚀", memberId: THEO.id }),
];

export const SCREEN_ORPHANED_REACTIONS = [
  ...SCREEN_REACTIONS,
  reaction({ emoji: "🔥", memberId: ADA.id, anchorKey: SCREEN_ORPHANED_KEY }),
];

export const SCREEN_PRESENCE_PEOPLE: ReadonlyArray<StoryPresenceEntry> = [
  { kind: "member", memberId: GRACE.id, name: "Grace Hopper" },
  { kind: "member", memberId: KAI.id, name: "Kai Tanaka" },
];

export const SCREEN_PRESENCE_CROWD: ReadonlyArray<StoryPresenceEntry> = [
  ...SCREEN_PRESENCE_PEOPLE,
  { kind: "member", memberId: MIRA.id, name: "Mira Patel" },
  { kind: "member", memberId: THEO.id, name: "Theo Okafor" },
  { kind: "member", memberId: ADA.id, name: "Ada Byrne" },
];

export const SCREEN_PRESENCE_BUSY: ReadonlyArray<StoryPresenceEntry> = Array.makeBy(
  40,
  (index): StoryPresenceEntry => ({
    kind: "member",
    memberId: `member-busy-${index}`,
    name: `Teammate ${index + 1}`,
  }),
);

export const SCREEN_PRESENCE_AGENT_WRITING: ReadonlyArray<StoryPresenceEntry> = [
  { kind: "agent", writing: true },
  ...SCREEN_PRESENCE_PEOPLE,
];
