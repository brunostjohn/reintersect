import type { JSONContent } from "@tiptap/core";
import type { DiscordRenderResources } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  documentNode,
  headingNode,
  MentionIdSchema,
  makeExternalReferenceNode,
  makeMentionNode,
  makePollNode,
  paragraphNode,
  personMentionNode,
  textDocument,
  textNode,
} from "#isomorphic/index.ts";
import { EMPTY_DISCORD_RESOURCES, tiptapToDiscord } from "./index.ts";

const VIEW_URL = "https://app.reintersect.com/c/design/p/launch";
const ASSETS = "https://api.reintersect.com/connect/view/cn_1/k3y/assets";
const ADA = "123456789012345678";
const BO = "223456789012345678";

const LOSSY_FOOTER = `-# Some of this only renders in Reintersect · [View in full](<${VIEW_URL}>)`;

const message = (body: string, footer?: string) =>
  footer === undefined ? body : `${body}\n\n${footer}`;

const render = (content: JSONContent, title?: JSONContent) =>
  tiptapToDiscord({ type: "posts", content, title, viewUrl: VIEW_URL });

const linked = (label: string, href: string) =>
  textNode(label, [{ type: "link", attrs: { href } }]);

const listItem = (value: string, ...children: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "listItem",
  content: [paragraphNode([textNode(value)]), ...children],
});

const list = (
  type: "bulletList" | "orderedList",
  items: ReadonlyArray<JSONContent>,
  attrs?: Record<string, unknown>,
): JSONContent => ({ type, ...(attrs === undefined ? {} : { attrs }), content: [...items] });

const tableCell = (type: "tableCell" | "tableHeader", value: string): JSONContent => ({
  type,
  content: [paragraphNode(value === "" ? [] : [textNode(value)])],
});

const RESOURCES: DiscordRenderResources = {
  ...EMPTY_DISCORD_RESOURCES,
  decisions: { dec_old: { title: "Retry stalled jobs after 30 seconds", status: "superseded" } },
  files: {
    img_1: {
      kind: "image",
      name: "diagram.png",
      mimeType: "image/png",
      size: 2048,
      url: `${ASSETS}/img_1`,
      durationMs: null,
      viewerUrl: VIEW_URL,
    },
    file_1: {
      kind: "file",
      name: "spec.pdf",
      mimeType: "application/pdf",
      size: 1024,
      url: `${ASSETS}/file_1/download`,
      durationMs: null,
      viewerUrl: VIEW_URL,
    },
    vid_1: {
      kind: "video",
      name: "demo.mp4",
      mimeType: "video/mp4",
      size: 4096,
      url: `${VIEW_URL}?video=vid_1`,
      durationMs: 151_000,
      viewerUrl: VIEW_URL,
    },
  },
};

describe("tiptapToDiscord", () => {
  it("maps every mark onto Discord markdown", () => {
    const result = render(
      documentNode([
        paragraphNode([
          textNode("bold", [{ type: "bold" }]),
          textNode(" "),
          textNode("it", [{ type: "italic" }]),
          textNode(" "),
          textNode("under", [{ type: "underline" }]),
          textNode(" "),
          textNode("gone", [{ type: "strike" }]),
          textNode(" "),
          textNode("x()", [{ type: "code" }]),
          textNode(" "),
          textNode("site", [
            { type: "link", attrs: { href: "https://example.com" } },
            { type: "bold" },
          ]),
        ]),
      ]),
    );

    expect(result).toEqual({
      content: message("**bold** *it* __under__ ~~gone~~ `x()` [**site**](<https://example.com/>)"),
      allowedMentionUserIds: [],
      lossy: false,
      truncated: false,
    });
  });

  it("nests overlapping marks and keeps whitespace outside the delimiters", () => {
    const result = render(
      documentNode([
        paragraphNode([
          textNode("a ", [{ type: "bold" }]),
          textNode("b", [{ type: "bold" }, { type: "italic" }]),
          textNode(" c", [{ type: "italic" }]),
          textNode(" plain"),
        ]),
      ]),
    );

    expect(result.content).toBe(message("**a *b*** *c* plain"));
  });

  it("separates a closing and an opening delimiter that would merge", () => {
    const result = render(
      documentNode([
        paragraphNode([textNode("a", [{ type: "bold" }]), textNode("b", [{ type: "italic" }])]),
      ]),
    );

    expect(result.content).toBe(message("**a**\u200b*b*"));
  });

  it("renders links whose text is their address bare, and refuses unsafe links", () => {
    const result = render(
      documentNode([
        paragraphNode([
          linked("https://example.com/docs", "https://example.com/docs"),
          textNode(" "),
          linked("example.com", "https://example.com"),
          textNode(" "),
          linked("script", "javascript:alert(1)"),
          textNode(" "),
          linked("[x] (y)", "https://example.com/a_(b)"),
        ]),
      ]),
    );

    expect(result.content).toBe(
      message(
        "<https://example.com/docs> <https://example.com/> script [\\[x\\] (y)](<https://example.com/a_%28b%29>)",
      ),
    );
  });

  it("renders headings at three levels at most, with paragraphs between blocks", () => {
    const result = render(
      documentNode([
        headingNode(1, [textNode("Plan")]),
        paragraphNode([textNode("line one"), { type: "hardBreak" }, textNode("line two")]),
        headingNode(2, [textNode("Next")]),
        { type: "heading", attrs: { level: 4 }, content: [textNode("Deep")] },
        { type: "horizontalRule" },
        paragraphNode([textNode("after the rule")]),
      ]),
    );

    expect(result.content).toBe(
      message("# Plan\n\nline one\nline two\n\n## Next\n\n### Deep\n\nafter the rule"),
    );
  });

  it("nests bullet and ordered lists with two spaces per level", () => {
    const result = render(
      documentNode([
        list("bulletList", [
          listItem(
            "one",
            list("orderedList", [
              listItem("a"),
              listItem(
                "b",
                list("bulletList", [listItem("deep", list("bulletList", [listItem("deeper")]))]),
              ),
            ]),
          ),
          listItem("two"),
        ]),
        list("orderedList", [listItem("third"), listItem("fourth")], { start: 3 }),
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [paragraphNode([textNode("first")]), paragraphNode([textNode("second")])],
            },
          ],
        },
      ]),
    );

    expect(result.content).toBe(
      message(
        [
          "- one\n  1. a\n  2. b\n    - deep\n    - deeper\n- two",
          "3. third\n4. fourth",
          "- first\n  second",
        ].join("\n\n"),
      ),
    );
  });

  it("renders block quotes line by line and Reintersect quotes with their caption", () => {
    const result = render(
      documentNode([
        {
          type: "blockquote",
          content: [
            paragraphNode([textNode("quoted")]),
            paragraphNode([textNode("more"), { type: "hardBreak" }, textNode("lines")]),
          ],
        },
        { type: "quote", attrs: {}, content: [paragraphNode([textNode("said before")])] },
      ]),
    );

    expect(result.content).toBe(message("> quoted\n> more\n> lines\n\n> Quoting:\n> said before"));
  });

  it("renders fenced code blocks with their language and breaks inner fences", () => {
    const result = render(
      documentNode([
        {
          type: "codeBlock",
          attrs: { language: "ts" },
          content: [textNode("const a = 1;\nconst b = **2**;")],
        },
        { type: "codeBlock", attrs: { language: "not a language" }, content: [textNode("x")] },
        { type: "codeBlock", content: [textNode("```\nnested\n```")] },
        paragraphNode([textNode("a`b", [{ type: "code" }])]),
      ]),
    );

    expect(result.content).toBe(
      message(
        [
          "```ts\nconst a = 1;\nconst b = **2**;\n```",
          "```\nx\n```",
          "```\n`\u200b``\nnested\n`\u200b``\n```",
          "`` a`b ``",
        ].join("\n\n"),
      ),
    );
  });

  it("pings external Discord people and names everyone else", () => {
    const content = documentNode([
      paragraphNode([
        textNode("Hi "),
        personMentionNode("member_ada", "Ada Lovelace"),
        textNode(", "),
        personMentionNode("member_bo", "Bo"),
        textNode(", "),
        personMentionNode("member_cy", "Cy"),
        textNode(" and "),
        personMentionNode("member_ada", "Ada Lovelace"),
        textNode(" in "),
        makeMentionNode({
          itemType: "circle",
          id: MentionIdSchema.make("circle_1"),
          text: "Design",
          emoji: "🎨",
        }),
      ]),
    ]);
    const discordIds: Record<string, string> = {
      member_ada: ADA,
      member_cy: "12",
      circle_1: BO,
    };

    const result = tiptapToDiscord({
      type: "comments",
      content,
      viewUrl: VIEW_URL,
      discordUserId: (mention) => Option.fromNullable(discordIds[mention.id]),
    });

    expect(result.content).toBe(message(`Hi <@${ADA}>, @Bo, @Cy and <@${ADA}> in Design`));
    expect(result.allowedMentionUserIds).toEqual([ADA]);
  });

  it("renders standard emoji as characters and custom emoji by name", () => {
    const result = render(
      documentNode([
        paragraphNode([
          { type: "emoji", attrs: { name: "grinning" } },
          textNode(" "),
          { type: "emoji", attrs: { name: "not_a_real_emoji" } },
          textNode(" "),
          { type: "customEmoji", attrs: { id: "emoji_1", name: "party_parrot" } },
        ]),
      ]),
    );

    expect(result.content).toBe(message("😀 :not\\_a\\_real\\_emoji: :party\\_parrot:"));
  });

  it("escapes Discord markdown in text and never lets text ping", () => {
    const result = render(
      textDocument([
        `*a* _b_ ~c~ \`d\` ||e|| [f](g) <@${ADA}> <t:1> \\ @everyone @Here`,
        "see https://example.com/a_b*c and_d",
        "# not heading",
        "> not quote",
        "- not list",
        "1. not ordered",
        "-# not subtext",
      ]),
    );

    expect(result.content).toBe(
      message(
        [
          `\\*a\\* \\_b\\_ \\~c\\~ \\\`d\\\` \\|\\|e\\|\\| \\[f\\](g) \\<@${ADA}> \\<t:1> \\\\ @\u200beveryone @\u200bHere`,
          "see https://example.com/a_b*c and\\_d",
          "\\# not heading",
          "\\> not quote",
          "\\- not list",
          "1\\. not ordered",
          "\\-# not subtext",
        ].join("\n\n"),
      ),
    );
    expect(result.allowedMentionUserIds).toEqual([]);
  });

  it("links images, files and videos to their asset routes", () => {
    const content = documentNode([
      { type: "image", attrs: { id: "img_1", src: "https://cdn.test/a.png", title: "Diagram" } },
      { type: "file", attrs: { id: "file_1", title: "spec.pdf", size: 1024 } },
      { type: "video", attrs: { id: "vid_1", title: "Demo" } },
      { type: "imagePlaceholder", attrs: { id: "pending" } },
    ]);

    expect(
      tiptapToDiscord({ type: "posts", content, viewUrl: VIEW_URL, resources: RESOURCES }).content,
    ).toBe(
      message(
        [
          `[**Diagram**](<${ASSETS}/img_1>) · Image`,
          `[**spec.pdf**](<${ASSETS}/file_1/download>) · PDF · 1.0 KB`,
          `[**Demo**](<${VIEW_URL}?video=vid_1>) · Video · 2:31`,
        ].join("\n\n"),
      ),
    );
    expect(render(content).content).toBe(
      message(
        [
          `[**Diagram**](<${VIEW_URL}>) · Image`,
          `[**spec.pdf**](<${VIEW_URL}>) · File`,
          `[**Demo**](<${VIEW_URL}>) · Video`,
        ].join("\n\n"),
      ),
    );
  });

  it("renders references and decisions as one summary line each", () => {
    const decisionUrl = `${VIEW_URL}?from=discord#decision`;
    const result = tiptapToDiscord({
      type: "posts",
      viewUrl: VIEW_URL,
      resources: RESOURCES,
      content: documentNode([
        paragraphNode([
          textNode("See "),
          makeExternalReferenceNode({
            provider: "linear",
            identifier: "REI-123",
            url: "https://linear.app/acme/issue/REI-123/fix",
            title: "Fix retries",
          }),
        ]),
        {
          type: "referenceBlock",
          attrs: {
            provider: "reintersect",
            identifier: "decision:dec_old",
            url: decisionUrl,
            title: "Retry",
          },
        },
      ]),
    });

    expect(result.content).toBe(
      message(
        [
          "See [**Fix retries**](<https://linear.app/acme/issue/REI-123/fix>) · Linear issue REI-123",
          `[**Retry stalled jobs after 30 seconds**](<${decisionUrl}>) · Decision, superseded`,
        ].join("\n\n"),
      ),
    );
    expect(result.lossy).toBe(false);
  });

  it("renders a poll and a table as text Discord can show", () => {
    const poll = makePollNode({
      id: "poll_launch_day",
      question: "Which day do we launch?",
      options: [
        { id: "option_thursday", label: "Thursday" },
        { id: "option_friday", label: "Friday" },
      ],
      allowMultiple: false,
      closesAt: null,
      published: true,
    });
    const table: JSONContent = {
      type: "table",
      content: [
        [tableCell("tableHeader", "Owner"), tableCell("tableHeader", "Plan")],
        [tableCell("tableCell", "Fabia"), tableCell("tableCell", "Ship Thursday")],
        [tableCell("tableCell", "Bo"), tableCell("tableCell", "")],
      ].map((cells) => ({ type: "tableRow", content: cells })),
    };

    const result = render(documentNode([poll, table]));

    expect(result.content).toBe(
      message(
        [
          "-# Poll · Choose one answer\n**Which day do we launch?**\n- Thursday\n- Friday",
          "-# Voting happens in Reintersect. Reply in this thread to share your pick.",
          `\`\`\`\nOwner | Plan\n${"-".repeat(5)}-+-${"-".repeat(13)}\nFabia | Ship Thursday\nBo    |\n\`\`\``,
        ].join("\n\n"),
        LOSSY_FOOTER,
      ),
    );
    expect(result.lossy).toBe(true);
  });

  it("renders an app block as its linked title over its summary", () => {
    const result = render(
      documentNode([
        {
          type: "integrationBlock",
          attrs: {
            blockId: "block_deploy_web",
            appId: "app_deploys",
            blockType: "deploy",
            title: "Deploy web",
            summary: "Ships main to production after approval.",
          },
        },
      ]),
    );

    expect(result.content).toBe(
      message(`[**Deploy web**](<${VIEW_URL}>)\nShips main to production after approval.`),
    );
    expect(result.lossy).toBe(false);
  });

  it("collapses unsupported nodes, drops placeholders and uses the lossy footer", () => {
    const result = render(
      documentNode([
        {
          type: "details",
          content: [
            { type: "detailsSummary", content: [textNode("Why")] },
            { type: "detailsContent", content: [paragraphNode([textNode("Because")])] },
          ],
        },
        { type: "agentBlock", attrs: { id: "a1" } },
        paragraphNode([textNode("At "), { type: "videoMoment", attrs: { timeMs: 1000 } }]),
      ]),
    );

    expect(result).toEqual({
      content: message("· Details\n\nAt \\[Video moment\\]", LOSSY_FOOTER),
      allowedMentionUserIds: [],
      lossy: true,
      truncated: false,
    });
  });

  it("puts the title first in bold and a sub-reply's prefix above everything", () => {
    const title = documentNode([paragraphNode([textNode("Launch plan")])]);

    expect(render(textDocument("Body"), title).content).toBe(message("**Launch plan**\n\nBody"));

    const pinged = tiptapToDiscord({
      type: "comments",
      content: textDocument("Agreed"),
      viewUrl: VIEW_URL,
      replyingTo: { name: "Ada Lovelace", userId: Option.some(ADA) },
    });
    const named = tiptapToDiscord({
      type: "comments",
      content: textDocument("Agreed"),
      viewUrl: VIEW_URL,
      replyingTo: { name: "*Bo*", userId: Option.none() },
    });

    expect(pinged.content).toBe(message(`-# Replying to <@${ADA}>\nAgreed`));
    expect(pinged.allowedMentionUserIds).toEqual([ADA]);
    expect(named.content).toBe(message("-# Replying to \\*Bo\\*\nAgreed"));
    expect(named.allowedMentionUserIds).toEqual([]);
  });

  it("renders an empty document as a placeholder", () => {
    expect(render(documentNode())).toEqual({
      content: message("(empty)"),
      allowedMentionUserIds: [],
      lossy: false,
      truncated: false,
    });
  });
});
