// i18n-ignore-file: storybook fixtures standing in for a story document, its runs, gates and reactions
import type { StoryGateLabel } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import type { StoryRunBarRun } from "./runBarState";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { createTextAnchor } from "@reintersect/tiptap/isomorphic";
import { documentNode, textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import {
  STORY_GATE_MARK,
  STORY_NODE,
  storyReactionAnchorKey,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Duration } from "effect";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

export const DOCUMENT_STORY_ID = "story-launch";

export const DOCUMENT_NOW = Date.now();

export const DOCUMENT_WORKSPACE = "Acme";

const VIEWER_MEMBER_ID = STORY_ZERO_SESSION.memberId;

export const DESIGN_GATE = circleStoryGate("team-design");

export const GRACE_GATE = pairStoryGate(VIEWER_MEMBER_ID, "member-grace");

export const ONLY_YOU_GATE = memberStoryGate(VIEWER_MEMBER_ID);

const GATE_LABELS: ReadonlyArray<readonly [StoryGate, StoryGateLabel]> = [
  [DESIGN_GATE, { kind: "circle", label: "Design", people: [], peopleCount: 6 }],
  [GRACE_GATE, { kind: "pair", label: "Grace", people: [], peopleCount: 2 }],
  [ONLY_YOU_GATE, { kind: "member", label: "You", people: [], peopleCount: 1 }],
];

export const documentGateLabel = (gate: StoryGate) =>
  GATE_LABELS.find(([known]) => known === gate)?.[1];

const block = (blockId: string, ...content: ReadonlyArray<JSONContent>) => ({
  type: "paragraph",
  attrs: { blockId },
  content: [...content],
});

const title = (text: string) => ({
  type: STORY_NODE.title,
  attrs: { emoji: "🚀" },
  content: [textNode(text)],
});

export const INTRO_BLOCK_ID = "block-intro";

export const AGENT_BLOCK_IDS = ["block-agent-1", "block-agent-2"] as const;

export const AFTER_BLOCK_ID = "block-after";

export const INTRO_TEXT = "The mobile launch moved to Friday so QA can finish the payments flow.";

export const AGENT_TEXTS = [
  "Grace confirmed the release checklist is done and the rollback plan is written up.",
  "The only open item is the App Store review, which usually takes two days.",
];

export const AFTER_TEXT = "Kai will post the build number in Mobile once it's uploaded.";

export const RUN_DOCUMENT = documentNode([
  title("Mobile launch"),
  block(INTRO_BLOCK_ID, textNode(INTRO_TEXT)),
  block(AGENT_BLOCK_IDS[0], textNode(AGENT_TEXTS[0] ?? "")),
  block(AGENT_BLOCK_IDS[1], textNode(AGENT_TEXTS[1] ?? "")),
  block(AFTER_BLOCK_ID, textNode(AFTER_TEXT)),
]);

const gated = (gate: StoryGate, text: string) => ({
  type: "text",
  text,
  marks: [{ type: STORY_GATE_MARK, attrs: { gate } }],
});

export const GATED_BLOCK_IDS = {
  everyone: "block-everyone",
  circle: "block-design",
  pair: "block-grace",
  member: "block-only-you",
} as const;

export const GATED_DOCUMENT = documentNode([
  title("Mobile launch"),
  block(GATED_BLOCK_IDS.everyone, textNode("Everyone in the story can read this line.")),
  {
    type: STORY_NODE.privateSection,
    attrs: { blockId: "section-design", gate: DESIGN_GATE },
    content: [block(GATED_BLOCK_IDS.circle, textNode("The Design circle sees this section."))],
  },
  block(GATED_BLOCK_IDS.pair, gated(GRACE_GATE, "Only Grace and you can read this sentence.")),
  block(GATED_BLOCK_IDS.member, gated(ONLY_YOU_GATE, "A note only you can read.")),
]);

const RUN_FINISHED_AT = DOCUMENT_NOW - Duration.toMillis(Duration.minutes(2));

export const documentRun = (overrides: Partial<StoryRunBarRun> = {}) => ({
  id: "run-launch",
  storyId: DOCUMENT_STORY_ID,
  memberId: VIEWER_MEMBER_ID,
  kind: "prompt",
  state: "applied",
  promptBlockId: null,
  anchor: null,
  instruction: "Summarise where the launch stands",
  gateKind: "story",
  gateKey: "story",
  segmentBlockIds: [...AGENT_BLOCK_IDS],
  writeIds: [],
  retryOfRunId: null,
  attempt: 1,
  error: null,
  undoRequestedAt: null,
  settledAt: null,
  createdAt: RUN_FINISHED_AT - 9000,
  finishedAt: RUN_FINISHED_AT,
  updatedAt: RUN_FINISHED_AT,
  ...overrides,
});

export const EXPIRED_RUN_FINISHED_AT = DOCUMENT_NOW - Duration.toMillis(Duration.minutes(20));

const passageIn = (blockId: string, text: string, exact: string) => {
  const start = text.indexOf(exact);

  return { blockId, ...createTextAnchor({ text: `${text}\n`, start, end: start + exact.length }) };
};

export const STEERED_PASSAGE = passageIn(AFTER_BLOCK_ID, AFTER_TEXT, "post the build number");

const REACTORS = [
  { id: VIEWER_MEMBER_ID, user: { id: STORY_ZERO_SESSION.userId, name: "Riley Chen" } },
  { id: "member-grace", user: { id: "user-grace", name: "Grace Hopper" } },
  { id: "member-kai", user: { id: "user-kai", name: "Kai Brennan" } },
];

interface DocumentReactionOptions {
  readonly id: string;
  readonly emoji: string;
  readonly reactor: number;
  readonly anchor: ReturnType<typeof passageIn> | null;
}

const reaction = ({ id, emoji, reactor, anchor }: DocumentReactionOptions) => ({
  id,
  storyId: DOCUMENT_STORY_ID,
  memberId: REACTORS[reactor]?.id ?? VIEWER_MEMBER_ID,
  emoji,
  anchor,
  anchorKey: storyReactionAnchorKey(anchor ?? undefined),
  gateKind: "story",
  gateKey: "story",
  createdAt: DOCUMENT_NOW,
  member: REACTORS[reactor],
});

const FRIDAY = passageIn(INTRO_BLOCK_ID, INTRO_TEXT, "moved to Friday");

const ROLLBACK = passageIn(AGENT_BLOCK_IDS[0], AGENT_TEXTS[0] ?? "", "rollback plan");

const GONE = passageIn(AFTER_BLOCK_ID, "Kai will post the TestFlight link.", "TestFlight link");

export const PASSAGE_REACTIONS = [
  reaction({ id: "reaction-friday-1", emoji: "🎉", reactor: 1, anchor: FRIDAY }),
  reaction({ id: "reaction-friday-2", emoji: "🎉", reactor: 0, anchor: FRIDAY }),
  reaction({ id: "reaction-friday-3", emoji: "👀", reactor: 2, anchor: FRIDAY }),
  reaction({ id: "reaction-rollback", emoji: "🙏", reactor: 2, anchor: ROLLBACK }),
  reaction({ id: "reaction-story", emoji: "🔥", reactor: 1, anchor: null }),
];

export const ORPHANED_PASSAGE_REACTIONS = [
  ...PASSAGE_REACTIONS,
  reaction({ id: "reaction-gone", emoji: "👍", reactor: 1, anchor: GONE }),
];
