import type {
  StoryChartPoint,
  StoryOp,
  StoryOpKind,
  StoryParagraph,
  StorySentence,
  SubmitStoryUpdate,
} from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type {
  StoryBlockView,
  StoryEvidenceEntry,
  StoryOpAt,
  StoryPassContext,
} from "#stories/write/types";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, Option } from "effect";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { StoryPass } from "#stories/write/types";

type OpOf<Kind extends StoryOpKind> = Extract<StoryOp, { readonly kind: Kind }>;

export const utc = (iso: string) => DateTime.unsafeMake(iso);

export const NOW = utc("2026-10-24T12:00:00.000Z");

export const STARTED = utc("2026-09-01T09:00:00.000Z");

export const EDITED_AT = utc("2026-10-23T10:30:00.000Z");

export const CIRCLE_GATE = circleStoryGate("team_private");

export const PAIR_GATE = pairStoryGate("member_a", "member_b");

export const OTHER_GATE = circleStoryGate("team_other");

export const evidence = (
  key: string,
  overrides: Partial<StoryEvidenceEntry> = {},
): StoryEvidenceEntry => ({
  key,
  kind: "message",
  provenance: { kind: "post", ref: `post_${key}`, quote: null },
  gate: null,
  at: utc("2026-10-23T10:00:00.000Z"),
  authorMemberId: "member_a",
  sourceKey: "conv:post_1",
  excerpt: "The launch moved to Friday.",
  phase: null,
  ...overrides,
});

export const DEFAULT_EVIDENCE = [
  evidence("e1"),
  evidence("e2", { kind: "statusChange", phase: "doing", at: utc("2026-10-23T11:00:00.000Z") }),
  evidence("e3", { kind: "decision", at: utc("2026-10-23T12:00:00.000Z") }),
  evidence("e4", { gate: CIRCLE_GATE, at: utc("2026-10-23T10:40:00.000Z") }),
  evidence("e5", { kind: "statusChange", phase: "done", at: utc("2026-10-23T13:00:00.000Z") }),
  evidence("a1", { at: utc("2026-09-10T09:00:00.000Z") }),
];

export const PUBLIC_TEAM_ID = "team_public";

export const QUOTABLE_EVIDENCE = [
  evidence("e6", {
    provenance: { kind: "reply", ref: "reply_6", quote: null },
    run: { kind: "circle", teamId: PUBLIC_TEAM_ID },
    at: utc("2026-10-23T10:10:00.000Z"),
    excerpt: "We should ship the beta on Friday, QA is happy with it.",
  }),
  evidence("e7", {
    provenance: { kind: "reply", ref: "reply_7", quote: null },
    run: { kind: "circle", teamId: PUBLIC_TEAM_ID },
    authorMemberId: "member_b",
    at: utc("2026-10-23T10:05:00.000Z"),
    excerpt: "Friday works for me if the icons are done.",
  }),
  evidence("e8", {
    kind: "dmExcerpt",
    provenance: { kind: "dm_message", ref: "dm_8", quote: null },
    run: { kind: "dm", memberIds: ["member_a", "member_b"] },
    gate: PAIR_GATE,
    at: utc("2026-10-23T10:20:00.000Z"),
    excerpt: "Between us, I think Friday is tight.",
  }),
];

export const evidenceMap = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
  new Map(Array.map(entries, (entry) => [entry.key, entry] as const));

export const block = (
  blockId: string,
  overrides: Partial<StoryBlockView> = {},
): StoryBlockView => ({
  blockId,
  region: "body",
  gate: null,
  owner: "writer",
  lastHumanEditAt: Option.none(),
  kind: "paragraph",
  sentences: [{ text: "The team picked the new pricing.", cites: ["a1"] }],
  ...overrides,
});

export const titleBlock = block("title", {
  region: "title",
  kind: "storyTitle",
  sentences: [{ text: "Mobile app", cites: [] }],
});

export const passContext = (overrides: Partial<StoryPassContext> = {}): StoryPassContext => ({
  storyId: "story_1",
  pass: StoryPass.Audience(),
  covered: (gate) => gate === null,
  evidence: evidenceMap(DEFAULT_EVIDENCE),
  blocks: [titleBlock],
  title: { emoji: "\u{1F4F1}", title: "Mobile app", lastHumanEditAt: Option.none() },
  status: { phase: "discussing", phaseSource: "machine", phaseChangedAt: STARTED },
  waitingOnCandidates: new Set(["member_b"]),
  sourcePhases: ["discussing", "doing"],
  sourceTitles: [],
  deletedSentences: [],
  storyStartedAt: STARTED,
  storyCreatedAt: STARTED,
  now: NOW,
  read: { doc: { type: "doc", content: [] }, blocks: [], coreSeq: 0 },
  unsettledBlockIds: new Set(),
  ...overrides,
});

export const gatePass = StoryPass.Gate({ gate: CIRCLE_GATE });

export const words = (count: number) =>
  `${Array.join(
    Array.makeBy(count, (index) => `w${index}`),
    " ",
  )}.`;

export const sentence = (text: string, ...cite: ReadonlyArray<string>): StorySentence => ({
  text,
  cite,
});

export const paragraph = (...sentences: ReadonlyArray<StorySentence>): StoryParagraph => ({
  sentences,
});

export const indexed = (...ops: ReadonlyArray<StoryOp>): ReadonlyArray<StoryOpAt> =>
  Array.map(ops, (op, index) => ({ index, op }));

export const submitted = (
  ops: ReadonlyArray<StoryOp>,
  summary = "Now reflects the Friday launch.",
): SubmitStoryUpdate => ({ ops, summary });

const LAUNCH = sentence("The launch moved to Friday.", "e1");

export const rewriteNow = (overrides: Partial<OpOf<"RewriteNow">> = {}): OpOf<"RewriteNow"> => ({
  kind: "RewriteNow",
  paragraphs: [paragraph(LAUNCH)],
  why: "The launch date changed.",
  ...overrides,
});

export const addGatedNowSentence = (
  overrides: Partial<OpOf<"AddGatedNowSentence">> = {},
): OpOf<"AddGatedNowSentence"> => ({
  kind: "AddGatedNowSentence",
  sentence: sentence("The private circle agreed to ship the beta first.", "e4"),
  ...overrides,
});

export const addHistory = (overrides: Partial<OpOf<"AddHistory">> = {}): OpOf<"AddHistory"> => ({
  kind: "AddHistory",
  sentences: [LAUNCH],
  ...overrides,
});

export const foldHistory = (
  blockIds: ReadonlyArray<string>,
  overrides: Partial<OpOf<"FoldHistory">> = {},
): OpOf<"FoldHistory"> => ({
  kind: "FoldHistory",
  blockIds,
  sentences: [sentence("The team planned the launch.", "a1")],
  why: "Older entries say the same thing in fewer words.",
  overridesHuman: false,
  contradictingEvidence: [],
  ...overrides,
});

export const reviseBlock = (
  blockId: string,
  overrides: Partial<OpOf<"ReviseBlock">> = {},
): OpOf<"ReviseBlock"> => ({
  kind: "ReviseBlock",
  blockId,
  paragraphs: [paragraph(LAUNCH)],
  why: "The launch date changed.",
  overridesHuman: false,
  contradictingEvidence: [],
  ...overrides,
});

export const insertSection = (
  afterBlockId: string,
  overrides: Partial<OpOf<"InsertSection">> = {},
): OpOf<"InsertSection"> => ({
  kind: "InsertSection",
  afterBlockId,
  heading: "Launch",
  paragraphs: [paragraph(LAUNCH)],
  ...overrides,
});

export const deleteBlock = (
  blockId: string,
  overrides: Partial<OpOf<"DeleteBlock">> = {},
): OpOf<"DeleteBlock"> => ({
  kind: "DeleteBlock",
  blockId,
  why: "The plan it describes was dropped.",
  overridesHuman: false,
  contradictingEvidence: [],
  ...overrides,
});

export const setStatus = (overrides: Partial<OpOf<"SetStatus">> = {}): OpOf<"SetStatus"> => ({
  kind: "SetStatus",
  phase: "doing",
  waitingOn: [],
  evidence: ["e2"],
  whereStands: sentence("The team is building the Friday release.", "e2"),
  why: "The conversation moved to doing.",
  overridesHuman: false,
  contradictingEvidence: [],
  ...overrides,
});

export const retitle = (overrides: Partial<OpOf<"Retitle">> = {}): OpOf<"Retitle"> => ({
  kind: "Retitle",
  title: "Mobile launch",
  emoji: "\u{1F680}",
  why: "The story is now about the launch.",
  overridesHuman: false,
  contradictingEvidence: [],
  ...overrides,
});

export const insertChart = (
  afterBlockId: string,
  overrides: Partial<OpOf<"InsertChart">> = {},
): OpOf<"InsertChart"> => ({
  kind: "InsertChart",
  afterBlockId,
  title: sentence("Story activity by week.", "e1"),
  chartKind: "line",
  data: { source: "metric", metric: "activityByWeek" },
  ...overrides,
});

export const insertMessageRun = (
  afterBlockId: string,
  overrides: Partial<OpOf<"InsertMessageRun">> = {},
): OpOf<"InsertMessageRun"> => ({
  kind: "InsertMessageRun",
  afterBlockId,
  heading: null,
  narration: sentence("The team settled on a Friday beta.", "e6", "e7"),
  messages: ["e6", "e7"],
  ...overrides,
});

export const runBlock = (blockId: string, overrides: Partial<StoryBlockView> = {}) =>
  block(blockId, { kind: "messageRun", sentences: [], ...overrides });

export const evidenceChart = (
  points: ReadonlyArray<StoryChartPoint>,
  ...cite: ReadonlyArray<string>
): OpOf<"InsertChart">["data"] => ({ source: "evidence", points, cite });

export const chartBlock = (blockId: string, overrides: Partial<StoryBlockView> = {}) =>
  block(blockId, {
    kind: "storyChart",
    sentences: [{ text: "Signups by week.", cites: ["a1"] }],
    ...overrides,
  });

export const passResult = (
  ctx: StoryPassContext,
  ops: ReadonlyArray<StoryOp>,
  summary = "Now reflects the Friday launch.",
): StoryWriterPassResult => ({
  outcome: StoryWriterOutcome.Submitted({ ops, drops: [], problems: [], summary }),
  ctx,
  costUsd: 0.25,
  latencyMs: 1200,
  steps: 3,
  toolCalls: 1,
  repaired: false,
  model: "openai/gpt-6.1-sol",
  promptVersion: "test-prompt",
});
