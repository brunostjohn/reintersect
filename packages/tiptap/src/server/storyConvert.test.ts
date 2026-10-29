import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { documentNode, paragraphNode, textNode } from "#isomorphic/contentBuilders.ts";
import { plainTextFromContent } from "#isomorphic/plainText.ts";
import { STORY_GATE_MARK, STORY_NODE } from "#isomorphic/story/attrs.ts";
import { convertToMarkdown, convertToPlainText } from "./convert";

const GATE = "circle:team1";
const ANCHOR_ID = "abcdefghijklmnopqrstuv";

const CHART = {
  kind: "bar",
  title: "Signups",
  series: [{ name: "Week", points: [{ label: "Mon", value: 3 }] }],
};

const title = (emoji: string | null): JSONContent => ({
  type: STORY_NODE.title,
  attrs: { emoji },
  content: [textNode("Mobile app")],
});

const region = (kind: string): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { blockId: null, kind },
});

const messageRun = (source: JSONContent["attrs"], messageIds: ReadonlyArray<string>) => ({
  type: STORY_NODE.messageRun,
  attrs: { blockId: null, source, messageIds },
});

const HIDDEN_BLOCK: JSONContent = { type: STORY_NODE.hiddenBlock, attrs: { id: ANCHOR_ID } };

const HIDDEN_INLINE: JSONContent = { type: STORY_NODE.hiddenInline, attrs: { id: ANCHOR_ID } };

const AGENT_PROMPT: JSONContent = {
  type: STORY_NODE.agentPrompt,
  attrs: { blockId: null, runId: null, askedByMemberId: null, state: "draft" },
  content: [textNode("Summarize the launch")],
};

const GATE_MARK = { type: STORY_GATE_MARK, attrs: { gate: GATE } };

const CITATION = {
  type: "provenance",
  attrs: { sources: [{ kind: "chat_message", ref: "message1", quote: "Friday", gate: GATE }] },
};

const link = (href: string, linkTitle: string | null = null) => ({
  type: "link",
  attrs: { href, title: linkTitle },
});

const tableCell = (type: string, text: JSONContent): JSONContent => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [paragraphNode([text])],
});

const ownerTable = (owner: JSONContent): JSONContent => ({
  type: "table",
  content: [
    { type: "tableRow", content: [tableCell("tableHeader", textNode("Owner"))] },
    { type: "tableRow", content: [tableCell("tableCell", owner)] },
  ],
});

const STORY = documentNode([
  title("📱"),
  region("now"),
  paragraphNode([
    textNode("We "),
    HIDDEN_INLINE,
    textNode("shipped "),
    textNode("the beta", [GATE_MARK]),
    textNode("."),
  ]),
  {
    type: STORY_NODE.privateSection,
    attrs: { blockId: null, gate: GATE },
    content: [paragraphNode([textNode("The budget is tight.")])],
  },
  HIDDEN_BLOCK,
  AGENT_PROMPT,
  { type: STORY_NODE.live, attrs: { blockId: null, kind: "conversations" } },
  messageRun({ kind: "circle", teamId: "team1" }, ["m1", "m2"]),
  { type: STORY_NODE.chart, attrs: { blockId: null, chart: CHART, sources: [] } },
  paragraphNode([textNode("Launch is Friday.", [CITATION])]),
  region("history"),
]);

const STORY_MARKDOWN = [
  "# 📱 Mobile app",
  '<StoryRegion kind="now" />',
  'We shipped <Private gate="circle:team1">the beta</Private>.',
  '<Private gate="circle:team1">',
  "The budget is tight.",
  "</Private>",
  '<StoryLive kind="conversations" />',
  '<MessageRun source="circle:team1" ids="m1,m2" />',
  '<StoryChart title="Signups" />',
  "Launch is Friday.",
  '<StoryRegion kind="history" />',
].join("\n\n");

describe("convertToMarkdown for stories", () => {
  it.effect("renders the title, regions, gates, live blocks, runs, charts and citations", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("story", STORY)).toBe(STORY_MARKDOWN);
    }),
  );

  it.effect("renders a title without an emoji as a plain heading", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("story", documentNode([title(null)]))).toBe("# Mobile app");
    }),
  );

  it.effect("renders nothing for anchors and prompts", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        HIDDEN_BLOCK,
        paragraphNode([textNode("Body "), HIDDEN_INLINE, textNode("text")]),
        AGENT_PROMPT,
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe("# Mobile app\n\nBody text");
    }),
  );

  it.effect.each([
    {
      source: { kind: "dm", memberIds: ["alice", "bob"] },
      token: '<MessageRun source="dm:alice,bob" ids="msg_1" />',
    },
    {
      source: { kind: "agentChat", conversationId: "chat_1" },
      token: '<MessageRun source="agentChat:chat_1" ids="msg_1" />',
    },
  ])("renders a $source.kind message run without escaping its ids", ({ source, token }) =>
    Effect.gen(function* () {
      const document = documentNode([title(null), messageRun(source, ["msg_1"])]);

      expect(yield* convertToMarkdown("story", document)).toBe(`# Mobile app\n\n${token}`);
    }),
  );

  it.effect("escapes quotes and ampersands inside token attributes", () =>
    Effect.gen(function* () {
      const chart = { ...CHART, title: 'Launch "beta" & more' };
      const document = documentNode([
        title(null),
        { type: STORY_NODE.chart, attrs: { blockId: null, chart, sources: [] } },
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        '# Mobile app\n\n<StoryChart title="Launch &quot;beta&quot; &amp; more" />',
      );
    }),
  );

  it.effect("keeps the gate on private text inside a table cell", () =>
    Effect.gen(function* () {
      const document = documentNode([title(null), ownerTable(textNode("Ada", [GATE_MARK]))]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        '# Mobile app\n\n| Owner |\n| --- |\n| <Private gate="circle:team1">Ada</Private> |',
      );
    }),
  );

  it.effect("escapes every typed < so text can't pass for a tag", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        paragraphNode([textNode('<Private gate="circle:x">Fake</Private>')]),
        paragraphNode([textNode('<MessageRun ids="a" />')]),
        paragraphNode([textNode("Ship if a < b.")]),
        paragraphNode([textNode(String.raw`Typed \< stays text.`)]),
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        [
          "# Mobile app",
          String.raw`\<Private gate="circle:x">Fake\</Private>`,
          String.raw`\<MessageRun ids="a" />`,
          String.raw`Ship if a \< b.`,
          String.raw`Typed \\\< stays text.`,
        ].join("\n\n"),
      );
    }),
  );

  it.effect("keeps real gate wrappers exact around a typed closing tag", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        paragraphNode([textNode("We shipped "), textNode("</Private> the beta", [GATE_MARK])]),
        {
          type: STORY_NODE.privateSection,
          attrs: { blockId: null, gate: GATE },
          content: [paragraphNode([textNode("</Private> The budget is tight.")])],
        },
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        [
          "# Mobile app",
          String.raw`We shipped <Private gate="circle:team1">\</Private> the beta</Private>`,
          '<Private gate="circle:team1">',
          String.raw`\</Private> The budget is tight.`,
          "</Private>",
        ].join("\n\n"),
      );
    }),
  );

  it.effect("escapes a typed < inside a table cell", () =>
    Effect.gen(function* () {
      const document = documentNode([title(null), ownerTable(textNode("</Private> Ada"))]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        "# Mobile app\n\n| Owner |\n| --- |\n| \\</Private> Ada |",
      );
    }),
  );

  it.effect("leaves a typed < alone outside stories", () =>
    Effect.gen(function* () {
      const document = documentNode([paragraphNode([textNode("</Private> if a < b")])]);

      expect(yield* convertToMarkdown("posts", document)).toBe("</Private> if a < b");
    }),
  );

  it.effect("writes every link as [text](href), never as an autolink", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        paragraphNode([textNode("https://example.com", [link("https://example.com")])]),
        paragraphNode([textNode("/Private", [link("/Private")])]),
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        ["# Mobile app", "[https://example.com](https://example.com)", "[/Private](/Private)"].join(
          "\n\n",
        ),
      );
    }),
  );

  it.effect("percent-encodes < in a link href and escapes it in the title", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        paragraphNode([textNode("Notes", [link("</Private_x>", "<Private>")])]),
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        ["# Mobile app", String.raw`[Notes](%3C/Private%5Fx> "\<Private>")`].join("\n\n"),
      );
    }),
  );

  it.effect("escapes < in an image alt and title and keeps its src", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        {
          type: "image",
          attrs: {
            id: "img-1",
            src: "https://cdn.test/a.png",
            alt: "</Private>",
            title: "<Private>",
          },
        },
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        ["# Mobile app", String.raw`![\</Private>](https://cdn.test/a.png "\<Private>")`].join(
          "\n\n",
        ),
      );
    }),
  );

  it.effect("keeps autolinks outside stories", () =>
    Effect.gen(function* () {
      const document = documentNode([
        paragraphNode([textNode("https://example.com", [link("https://example.com")])]),
      ]);

      expect(yield* convertToMarkdown("posts", document)).toBe("<https://example.com>");
    }),
  );

  it.effect("drops a message run whose attrs don't decode", () =>
    Effect.gen(function* () {
      const document = documentNode([
        title(null),
        messageRun({ kind: "circle", teamId: "team1" }, []),
        paragraphNode([textNode("Body")]),
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe("# Mobile app\n\nBody");
    }),
  );

  it.effect("leads a dated History entry with the dates it stores, so agents still see them", () =>
    Effect.gen(function* () {
      const dated = (text: string, at: string, until: string | null): JSONContent => ({
        ...paragraphNode([textNode(text)]),
        attrs: { blockId: null, at, until },
      });
      const document = documentNode([
        title(null),
        region("history"),
        dated("The beta shipped.", "2026-10-03", null),
        dated("Pricing settled.", "2026-09-01", "2026-09-30"),
        paragraphNode([textNode("Undated.")]),
      ]);

      expect(yield* convertToMarkdown("story", document)).toBe(
        [
          "# Mobile app",
          '<StoryRegion kind="history" />',
          "2026-10-03: The beta shipped.",
          "2026-09-01 to 2026-09-30: Pricing settled.",
          "Undated.",
        ].join("\n\n"),
      );
      expect(yield* convertToPlainText("story", document)).toBe(
        "Mobile app\n\nThe beta shipped.\n\nPricing settled.\n\nUndated.",
      );
    }),
  );
});

describe("convertToPlainText for stories", () => {
  it.effect("keeps only the readable text", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("story", STORY)).toBe(
        "Mobile app\n\nWe shipped the beta.\n\nThe budget is tight.\n\nLaunch is Friday.",
      );
    }),
  );

  it.effect("matches the isomorphic plain text projection", () =>
    Effect.gen(function* () {
      const text = yield* convertToPlainText("story", STORY);

      expect(text.replace(/\s+/g, " ")).toBe(plainTextFromContent(STORY));
    }),
  );
});
