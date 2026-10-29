import type { JSONContent } from "@tiptap/core";
import type { CitationSourceData } from "#svelte/marks/provenance/types.ts";
import type { StoryBlockRun, StoryGateChoice } from "./types.ts";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Schema } from "effect";
import {
  privateSectionNode,
  STORY_FIXTURE_GATE_LABELS,
  STORY_FIXTURE_GATES,
  storyDocument,
  storyTitleNode,
} from "./storiesFixtures.ts";

export const PROMPT_BLOCK_ID = "block-prompt";

const text = (value: string, marks?: JSONContent["marks"]): JSONContent =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (blockId: string, ...content: JSONContent[]): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

const promptNode = (value: string, state: "draft" | "asked" = "draft"): JSONContent => ({
  type: STORY_NODE.agentPrompt,
  attrs: { blockId: PROMPT_BLOCK_ID, state },
  content: value === "" ? [] : [text(value)],
});

const LEAD = paragraph(
  "block-lead",
  text("We're shipping the iOS beta to the first 40 teams on Friday."),
);

const promptStory = (prompt: JSONContent) =>
  storyDocument(storyTitleNode("Mobile app launch"), LEAD, prompt);

export const PROMPT_DRAFT_EMPTY = promptStory(promptNode(""));

export const PROMPT_DRAFT_TYPED = promptStory(
  promptNode("Summarise what design agreed about onboarding"),
);

export const PROMPT_ASKED = promptStory(
  promptNode("Summarise what design agreed about onboarding", "asked"),
);

export const PROMPT_IN_PRIVATE_SECTION = storyDocument(storyTitleNode("Team changes", "🧭"), LEAD, {
  type: STORY_NODE.privateSection,
  attrs: { blockId: "block-private", gate: STORY_FIXTURE_GATES.circle },
  content: [promptNode("What did design decide about the handover?")],
});

export const FAILED_RUNS: Readonly<Record<string, StoryBlockRun>> = {
  [PROMPT_BLOCK_ID]: { runId: "run-failed", state: "failed" },
};

const live = (kind: string, blockId: string): JSONContent => ({
  type: STORY_NODE.live,
  attrs: { blockId, kind },
});

export const LIVE_BLOCKS_STORY = storyDocument(
  storyTitleNode("Mobile app launch"),
  LEAD,
  live("conversations", "block-live-conversations"),
  live("decisions", "block-live-decisions"),
  live("people", "block-live-people"),
  live("activity", "block-live-activity"),
  live("settled", "block-live-settled"),
);

const messageRun = (
  blockId: string,
  source: Readonly<Record<string, unknown>>,
  messageIds: ReadonlyArray<string>,
): JSONContent => ({
  type: STORY_NODE.messageRun,
  attrs: { blockId, source, messageIds },
});

export const MESSAGE_RUN_STORY = storyDocument(
  storyTitleNode("Pricing"),
  LEAD,
  messageRun("block-run-circle", { kind: "circle", teamId: "team-design" }, [
    "message-1",
    "message-2",
    "message-3",
  ]),
  messageRun("block-run-dm", { kind: "dm", memberIds: ["member-ada", "member-grace"] }, [
    "message-4",
  ]),
);

const provenance = (ref: string) => ({
  type: "provenance",
  attrs: { sources: [{ kind: "reply", ref, quote: "Ship the reply composer on Friday" }] },
});

export const CITED_STORY = storyDocument(
  storyTitleNode("Reply composer"),
  paragraph(
    "block-cited",
    text("The reply composer ships on Friday", [provenance("reply-member")]),
    text(" once QA signs off, "),
    text("and the old composer goes away a week later.", [provenance("reply-agent")]),
  ),
  paragraph("block-human", text("Ada will write the changelog.")),
);

export const BUBBLE_STORY = storyDocument(
  storyTitleNode("Mobile app launch"),
  paragraph("block-public", text("Push notifications stay behind a flag until crashes drop.")),
  paragraph(
    "block-public-next",
    text("The release candidate is on TestFlight and the listing is in review."),
  ),
  paragraph(
    "block-gated",
    text("We're shipping the iOS beta on Friday. "),
    text("Pricing stays at the founder rate until March,", [
      { type: STORY_GATE_MARK, attrs: { gate: STORY_FIXTURE_GATES.circle } },
    ]),
    text(" and Android follows two weeks later."),
  ),
  privateSectionNode(STORY_FIXTURE_GATES.pair),
);

const decodeGate = Schema.decodeUnknownOption(StoryGateSchema);

export const GATE_CHOICES: ReadonlyArray<StoryGateChoice> = Array.filterMap(
  [
    STORY_FIXTURE_GATES.member,
    STORY_FIXTURE_GATES.circle,
    STORY_FIXTURE_GATES.pair,
    STORY_FIXTURE_GATES.agentChat,
  ],
  (gate) =>
    Option.all({
      gate: decodeGate(gate),
      label: Option.fromNullable(STORY_FIXTURE_GATE_LABELS[gate]),
    }),
);

export const CITED_REPLY: CitationSourceData = {
  href: "/circles/design/conversation/post-1",
  postId: "post-1",
  teamId: "circle-1",
  message: {
    authorId: "member-ada",
    author: { id: "member-ada", kind: "member", name: "Ada Lovelace", imageUrl: undefined },
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Ship the reply composer on Friday once QA signs off." }],
        },
      ],
    },
    createdAt: 1_758_000_000_000,
    editedAt: null,
  },
};
