import type { StoryPhase } from "@reintersect/effect/schema";
import type { StorySearchResult } from "$lib/search/types";
import { m } from "@reintersect/copy/messages";
import { STORY_HIGHLIGHT_POST_TAG, STORY_HIGHLIGHT_PRE_TAG } from "$lib/search/storiesHits";
import { resultKey } from "$lib/search/types";

export const STORY_RESULTS_QUERY = "pricing";

const PRICING_WHERE = "Waiting on legal to sign off the annual plan copy before Thursday's launch.";

const LONG_TITLE =
  "Move every customer on the legacy pricing tiers to the new annual plans without breaking invoices that are already scheduled";

const EXCERPT_BEFORE = "…keep the annual ";
const EXCERPT_MATCH = "pricing";
const EXCERPT_AFTER = " toggle on the left so the monthly price never reads as the default…";

const LOCKED_EXCERPT_BEFORE = "…the enterprise ";
const LOCKED_EXCERPT_AFTER = " floor stays at 40 seats until finance agrees otherwise…";

const phaseLabel = (phase: StoryPhase) => m.circle_chat_status_phase({ phase });

const plain = (text: string) => [{ text, highlighted: false }];

export const STORY_RESULT: StorySearchResult = {
  key: resultKey("story", "story-pricing"),
  kind: "story",
  id: "story-pricing",
  title: "Pricing page refresh",
  context: phaseLabel("waiting"),
  emoji: "💸",
  phase: "waiting",
  whereStands: PRICING_WHERE,
  lockLabel: null,
  snippet: plain(PRICING_WHERE),
};

export const STORY_RESULT_LONG_TITLE: StorySearchResult = {
  ...STORY_RESULT,
  key: resultKey("story", "story-migration"),
  id: "story-migration",
  title: LONG_TITLE,
  context: phaseLabel("doing"),
  emoji: "🚚",
  phase: "doing",
  whereStands: "Half of the workspaces are on annual plans; the rest move next week.",
  snippet: plain("Half of the workspaces are on annual plans; the rest move next week."),
};

export const STORY_RESULT_NO_WHERE_STANDS: StorySearchResult = {
  ...STORY_RESULT,
  key: resultKey("story", "story-fresh"),
  id: "story-fresh",
  title: "Pricing for the education plan",
  context: phaseLabel("discussing"),
  emoji: "🎓",
  phase: "discussing",
  whereStands: null,
  snippet: undefined,
};

export const STORY_RESULT_EXCERPT_MATCH: StorySearchResult = {
  ...STORY_RESULT,
  key: resultKey("story", "story-checkout"),
  id: "story-checkout",
  title: "Checkout redesign",
  context: phaseLabel("doing"),
  emoji: "🛒",
  phase: "doing",
  whereStands: "Design review moved to Thursday.",
  snippet: [
    { text: EXCERPT_BEFORE, highlighted: false },
    { text: EXCERPT_MATCH, highlighted: true },
    { text: EXCERPT_AFTER, highlighted: false },
  ],
};

export const STORY_RESULT_LOCKED: StorySearchResult = {
  ...STORY_RESULT,
  key: resultKey("story", "story-enterprise"),
  id: "story-enterprise",
  title: "Enterprise deal terms",
  context: phaseLabel("waiting"),
  emoji: "🤝",
  phase: "waiting",
  whereStands: "Waiting on finance for the seat floor.",
  lockLabel: m.editor_stories_gate_tooltip_circle({ circle: "Product" }),
  snippet: [
    { text: LOCKED_EXCERPT_BEFORE, highlighted: false },
    { text: EXCERPT_MATCH, highlighted: true },
    { text: LOCKED_EXCERPT_AFTER, highlighted: false },
  ],
};

export const STORY_RESULT_NO_EMOJI: StorySearchResult = {
  ...STORY_RESULT,
  key: resultKey("story", "story-untitled"),
  id: "story-untitled",
  title: m.stories_untitled(),
  context: phaseLabel("quiet"),
  emoji: null,
  phase: "quiet",
  whereStands: null,
  snippet: undefined,
};

const highlighted = (text: string) =>
  `${STORY_HIGHLIGHT_PRE_TAG}${text}${STORY_HIGHLIGHT_POST_TAG}`;

const federation = (score: number) => ({
  _federation: { indexUid: "stories", queriesPosition: 0, weightedRankingScore: score },
});

const storyHit = (result: StorySearchResult, gate: string | null) => ({
  id: gate === null ? result.id : `${result.id}_${gate}`,
  storyId: result.id,
  gate,
  emoji: result.emoji,
  title: result.title,
  phase: result.phase,
  whereStands: result.whereStands,
  lastActivityAt: 1_791_200_000,
});

export const STORY_RESULT_HITS = [
  {
    ...storyHit(STORY_RESULT, null),
    _formatted: { text: "…the new page ships with the annual plans…", whereStands: PRICING_WHERE },
    ...federation(0.92),
  },
  {
    ...storyHit(STORY_RESULT_EXCERPT_MATCH, null),
    _formatted: {
      text: `${EXCERPT_BEFORE}${highlighted(EXCERPT_MATCH)}${EXCERPT_AFTER}`,
      whereStands: STORY_RESULT_EXCERPT_MATCH.whereStands,
    },
    ...federation(0.88),
  },
  {
    ...storyHit(STORY_RESULT_LOCKED, "circle:circle-product"),
    _formatted: {
      text: `${LOCKED_EXCERPT_BEFORE}${highlighted(EXCERPT_MATCH)}${LOCKED_EXCERPT_AFTER}`,
      whereStands: STORY_RESULT_LOCKED.whereStands,
    },
    ...federation(0.84),
  },
  {
    ...storyHit(STORY_RESULT_LONG_TITLE, null),
    _formatted: {
      text: "…every customer on the legacy tiers moves…",
      whereStands: STORY_RESULT_LONG_TITLE.whereStands,
    },
    ...federation(0.8),
  },
  {
    ...storyHit(STORY_RESULT_NO_WHERE_STANDS, null),
    _formatted: { text: "…seat-based or flat for schools…", whereStands: null },
    ...federation(0.74),
  },
];
