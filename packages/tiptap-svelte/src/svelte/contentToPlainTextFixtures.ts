import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import {
  detailsNode,
  MentionIdSchema,
  makeAgentBlockNode,
  makeCustomEmojiNode,
  makeExternalReferenceNode,
  makeMentionNode,
  makePollNode,
  makeReferenceBlockNode,
  makeVideoMomentNode,
  makeVideoQuoteNode,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic";

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

const listItem = (value: string): JSONContent => ({
  type: "listItem",
  content: [paragraph(text(value))],
});

const RICH_BLOCKS: ReadonlyArray<JSONContent> = [
  { type: "heading", attrs: { level: 2 }, content: [text("Launch notes")] },
  paragraph(
    text("A & B < C > D \"quoted\" 'single' &nbsp; literal space "),
    text("bold", [{ type: "bold" }]),
    text(" and "),
    text("a link", [{ type: "link", attrs: { href: "https://example.com/a?b=1&c=2" } }]),
    { type: "hardBreak" },
    text("after break "),
    text("code", [{ type: "code" }]),
  ),
  paragraph(
    makeMentionNode({
      itemType: "person",
      id: MentionIdSchema.make("member-1"),
      text: "Fabia Becaus",
    }),
    text(" shipped "),
    { type: "emoji", attrs: { name: "tada" } },
    text(" "),
    makeCustomEmojiNode({ id: "emoji-1", name: "partyparrot" }),
    text(" see "),
    makeExternalReferenceNode({
      provider: "linear",
      identifier: "REI-9",
      url: "https://linear.app/acme/issue/REI-9",
      title: "Fix the thing",
    }),
  ),
  { type: "bulletList", content: [listItem("first"), listItem("second")] },
  { type: "orderedList", content: [listItem("one"), listItem("two")] },
  { type: "blockquote", content: [paragraph(text("A quoted line."))] },
  { type: "codeBlock", attrs: { language: "ts" }, content: [text("const a = 1 < 2;\nreturn a;")] },
  { type: "horizontalRule" },
  paragraph(text("Ends here.")),
];

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const STORY = doc(
  { type: STORY_NODE.title, attrs: { emoji: "🚀" }, content: [text("Mobile launch")] },
  { type: STORY_NODE.region, attrs: { kind: "now" } },
  paragraph(
    text("The beta ships Friday "),
    text("at the founder rate", [{ type: STORY_GATE_MARK, attrs: { gate: "circle:team-design" } }]),
    text("."),
  ),
  {
    type: STORY_NODE.privateSection,
    attrs: { gate: "pair:member-ada:member-grace" },
    content: [paragraph(text("Grace moves to payments after launch."))],
  },
  { type: STORY_NODE.hiddenBlock, attrs: { id: "hiddenBlockAnchor00001" } },
  paragraph(
    text("The build is"),
    { type: STORY_NODE.hiddenInline, attrs: { id: "hiddenInlineAnchor0001" } },
    text(" on TestFlight."),
  ),
  { type: STORY_NODE.region, attrs: { kind: "history" } },
  paragraph(text("In September the team chose React Native.")),
);

const IMAGE: JSONContent = {
  type: "image",
  attrs: { id: "image-1", src: "https://cdn.test/launch.png", alt: "Launch board", title: null },
};

const FILE: JSONContent = {
  type: "file",
  attrs: { id: "file-1", title: "Launch plan.pdf", type: "application/pdf", size: 2048 },
};

const VIDEO: JSONContent = {
  type: "video",
  attrs: {
    id: "video-1",
    title: "Demo.mp4",
    size: 4096,
    type: "video/mp4",
    durationMs: 65_000,
    aspectRatio: "16:9",
  },
};

const POLL = makePollNode({
  id: "poll-1",
  question: "Ship on Friday?",
  options: [
    { id: "yes", label: "Yes" },
    { id: "no", label: "No" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: true,
});

const QUOTE = makeVideoQuoteNode({
  assetId: "video-1",
  timeMs: 12_000,
  label: "Demo",
  text: "It stalls here.",
});

const REFERENCE_BLOCK = makeReferenceBlockNode({
  provider: "linear",
  identifier: "REI-9",
  url: "https://linear.app/acme/issue/REI-9",
  title: "Fix the thing",
});

const VIDEO_MOMENT = paragraph(
  text("Watch "),
  makeVideoMomentNode({ assetId: "video-1", timeMs: 83_000, label: "Demo" }),
  text(" again."),
);

const PROVENANCE = paragraph(
  text("We decided "),
  text("to ship Friday", [
    {
      type: "provenance",
      attrs: { sources: [{ kind: "post", ref: "post-1", quote: "ship Friday" }] },
    },
  ]),
  text("."),
);

export const NODE_PLAIN_TEXT_CASES: ReadonlyArray<
  readonly [string, TiptapContentType, JSONContent, string]
> = [
  [
    "image",
    "posts",
    doc(paragraph(text("Before")), IMAGE, paragraph(text("after"))),
    "Before after",
  ],
  ["file", "posts", doc(paragraph(text("Before")), FILE, paragraph(text("after"))), "Before after"],
  [
    "video",
    "posts",
    doc(paragraph(text("Before")), VIDEO, paragraph(text("after"))),
    "Before ▶ Demo.mp4 (1:05) after",
  ],
  [
    "poll",
    "posts",
    doc(paragraph(text("Before")), POLL, paragraph(text("after"))),
    "Before Ship on Friday? Yes No after",
  ],
  [
    "quote",
    "posts",
    doc(paragraph(text("Before")), QUOTE, paragraph(text("after"))),
    "Before Quoted It stalls here. after",
  ],
  [
    "referenceBlock",
    "posts",
    doc(paragraph(text("Before")), REFERENCE_BLOCK, paragraph(text("after"))),
    "Before REI-9 · Fix the thing after",
  ],
  ["videoMoment", "posts", doc(VIDEO_MOMENT), "Watch ▶ 1:23 Demo again."],
  ["provenance", "decisions", doc(PROVENANCE), "We decided to ship Friday."],
];

export const PLAIN_TEXT_FIXTURES: ReadonlyArray<readonly [TiptapContentType, JSONContent]> = [
  ["posts", { type: "doc", content: [...RICH_BLOCKS] }],
  [
    "comments",
    {
      type: "doc",
      content: [...RICH_BLOCKS, makeAgentBlockNode({ kind: "run", id: "run-1" })],
    },
  ],
  ["messages", { type: "doc", content: RICH_BLOCKS.filter(({ type }) => type !== "blockquote") }],
  [
    "decisions",
    {
      type: "doc",
      content: [
        ...RICH_BLOCKS,
        detailsNode({ title: "Why", content: [paragraph(text("Because it ships."))] }),
      ],
    },
  ],
  [
    "resolutionNote",
    {
      type: "doc",
      content: [paragraph(text("Resolved & closed "), { type: "emoji", attrs: { name: "+1" } })],
    },
  ],
  [
    "title",
    {
      type: "doc",
      content: [paragraph(text("Weekly <sync> "), { type: "emoji", attrs: { name: "tada" } })],
    },
  ],
  [
    "agentPrompt",
    {
      type: "doc",
      content: [
        paragraph(
          text("Summarise "),
          makeMentionNode({
            itemType: "person",
            id: MentionIdSchema.make("member-2"),
            text: "Ada",
          }),
          text(" & list items"),
        ),
        { type: "bulletList", content: [listItem("alpha"), listItem("beta")] },
      ],
    },
  ],
  ["story", STORY],
];
