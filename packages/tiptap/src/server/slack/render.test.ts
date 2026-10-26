import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, HashSet, Option } from "effect";
import {
  documentNode,
  headingNode,
  MentionIdSchema,
  makeExternalReferenceNode,
  makeMentionNode,
  makePollNode,
  paragraphNode,
  parseReferenceUrl,
  personMentionNode,
  textDocument,
  textNode,
} from "#isomorphic/index.ts";
import { sanitizeSharedDocument } from "#server/sharedDocument.ts";
import {
  SLACK_FALLBACK_TEXT_CHARS,
  SLACK_MAX_BLOCKS,
  SLACK_MAX_TEXT_CHARS,
  tiptapToSlack,
} from "./index.ts";
import { SLACK_TABLE_CELL_MAX_CHARS, SLACK_TABLE_MAX_ROWS } from "./table.ts";

const VIEW_URL = "https://app.reintersect.com/c/design/p/launch";

const LOSSY_FOOTER = {
  type: "context",
  elements: [
    {
      type: "mrkdwn",
      text: `Some of this only renders in Reintersect · <${VIEW_URL}|View in full>`,
    },
  ],
};

const render = (content: JSONContent, title?: JSONContent) =>
  tiptapToSlack({ type: "posts", content, title, viewUrl: VIEW_URL });

const text = (value: string) => ({ type: "text", text: value });

const section = (value: string) => ({ type: "rich_text_section", elements: [text(value)] });

const listItem = (value: string, ...children: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "listItem",
  content: [paragraphNode([textNode(value)]), ...children],
});

const list = (
  type: "bulletList" | "orderedList",
  items: ReadonlyArray<JSONContent>,
  attrs?: Record<string, unknown>,
): JSONContent => ({ type, ...(attrs === undefined ? {} : { attrs }), content: [...items] });

const circleMention = makeMentionNode({
  itemType: "circle",
  id: MentionIdSchema.make("circle_1"),
  text: "Design",
  emoji: "🎨",
});

const imageNode: JSONContent = {
  type: "image",
  attrs: { id: "img_1", src: "https://cdn.test/a.png", title: "Diagram", alt: null },
};

const tableCell = (type: "tableCell" | "tableHeader", value: string): JSONContent => ({
  type,
  content: [paragraphNode(value === "" ? [] : [textNode(value)])],
});

const tableNode = (...rows: ReadonlyArray<ReadonlyArray<JSONContent>>): JSONContent => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: [...cells] })),
});

const preformatted = (value: string) => ({
  type: "rich_text",
  elements: [{ type: "rich_text_preformatted", elements: [text(value)] }],
});

const YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

const embedBlock: JSONContent = {
  type: "referenceBlock",
  attrs: { ...parseReferenceUrl(YOUTUBE_URL, { appOrigins: [] }), title: "Launch demo" },
};

const fileNode: JSONContent = {
  type: "file",
  attrs: { id: "file_1", title: "spec.pdf", size: 1024, type: "application/pdf" },
};

describe("tiptapToSlack", () => {
  it("maps marks and links onto rich text styles", () => {
    const result = render(
      documentNode([
        paragraphNode([
          textNode("bold", [{ type: "bold" }]),
          textNode(" "),
          textNode("it", [{ type: "italic" }]),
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
      text: "bold it gone x() site",
      blocks: [
        {
          type: "rich_text",
          elements: [
            {
              type: "rich_text_section",
              elements: [
                { type: "text", text: "bold", style: { bold: true } },
                text(" "),
                { type: "text", text: "it", style: { italic: true } },
                text(" "),
                { type: "text", text: "gone", style: { strike: true } },
                text(" "),
                { type: "text", text: "x()", style: { code: true } },
                text(" "),
                { type: "link", url: "https://example.com", text: "site", style: { bold: true } },
              ],
            },
          ],
        },
      ],
      truncated: false,
      unsupportedNodes: [],
    });
  });

  it("renders a link Slack would refuse as plain text in both renderings", () => {
    const linked = (label: string, href: string) =>
      textNode(label, [{ type: "link", attrs: { href } }]);
    const content = documentNode([
      paragraphNode([
        linked("script", "javascript:alert(1)"),
        textNode(" "),
        linked("broken", "not a url"),
        textNode(" "),
        linked("mail", "mailto:ada@acme.test"),
        textNode(" "),
        linked("site", "https://example.com/a?b=1"),
      ]),
    ]);
    const elements = [
      text("script"),
      text(" "),
      text("broken"),
      text(" "),
      { type: "link", url: "mailto:ada@acme.test", text: "mail" },
      text(" "),
      { type: "link", url: "https://example.com/a?b=1", text: "site" },
    ];

    for (const safeBlocks of [false, true]) {
      const result = tiptapToSlack({ type: "posts", content, viewUrl: VIEW_URL, safeBlocks });

      expect(result.blocks[0]).toEqual({
        type: "rich_text",
        elements: [{ type: "rich_text_section", elements }],
      });
    }
  });

  it("flattens nested bullet and ordered lists into indented list elements", () => {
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
      ]),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          { type: "rich_text_list", style: "bullet", indent: 0, elements: [section("one")] },
          {
            type: "rich_text_list",
            style: "ordered",
            indent: 1,
            elements: [section("a"), section("b")],
          },
          {
            type: "rich_text_list",
            style: "bullet",
            indent: 2,
            elements: [section("deep"), section("deeper")],
          },
          { type: "rich_text_list", style: "bullet", indent: 0, elements: [section("two")] },
        ],
      },
    ]);
    expect(result.text).toBe("• one\n  1. a\n  2. b\n    • deep\n    • deeper\n• two");
  });

  it("keeps ordered numbering across nested items and honours a start", () => {
    const result = render(
      documentNode([
        list("orderedList", [
          listItem("first", list("bulletList", [listItem("aside")])),
          listItem("second"),
        ]),
        list("orderedList", [listItem("third")], { start: 3 }),
      ]),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          { type: "rich_text_list", style: "ordered", indent: 0, elements: [section("first")] },
          { type: "rich_text_list", style: "bullet", indent: 1, elements: [section("aside")] },
          {
            type: "rich_text_list",
            style: "ordered",
            indent: 0,
            offset: 1,
            elements: [section("second")],
          },
          {
            type: "rich_text_list",
            style: "ordered",
            indent: 0,
            offset: 2,
            elements: [section("third")],
          },
        ],
      },
    ]);
    expect(result.text).toBe("1. first\n  • aside\n2. second\n3. third");
  });

  it("renders blockquotes and code blocks", () => {
    const result = render(
      documentNode([
        {
          type: "blockquote",
          content: [paragraphNode([textNode("quoted")]), paragraphNode([textNode("more")])],
        },
        {
          type: "codeBlock",
          attrs: { language: "ts" },
          content: [textNode("const a = 1;\nconst b = 2;")],
        },
      ]),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          { type: "rich_text_quote", elements: [text("quoted"), text("\n"), text("more")] },
          { type: "rich_text_preformatted", elements: [text("const a = 1;\nconst b = 2;")] },
        ],
      },
    ]);
    expect(result.text).toBe("&gt; quoted\n&gt; more\nconst a = 1;\nconst b = 2;");
  });

  it("merges headings and paragraphs into one run and renders rules as dividers", () => {
    const result = render(
      documentNode([
        headingNode(2, [textNode("Plan"), textNode(" now", [{ type: "italic" }])]),
        paragraphNode([textNode("line one"), { type: "hardBreak" }, textNode("line two")]),
        { type: "horizontalRule" },
      ]),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "text", text: "Plan", style: { bold: true } },
              { type: "text", text: " now", style: { italic: true, bold: true } },
              text("\n\n"),
              text("line one"),
              text("\n"),
              text("line two"),
            ],
          },
        ],
      },
      { type: "divider" },
    ]);
    expect(result.text).toBe("Plan now\n\nline one\nline two");
  });

  it("renders mentions as plain text through the label callback", () => {
    const content = documentNode([
      paragraphNode([
        textNode("Hi "),
        personMentionNode("member_1", "Ada Lovelace"),
        textNode(" in "),
        circleMention,
      ]),
    ]);
    const labelled = tiptapToSlack({
      type: "comments",
      content,
      viewUrl: VIEW_URL,
      mentionLabel: (mention) =>
        mention.itemType === "person" ? `Ada L. (${mention.id})` : `#${mention.text}`,
    });

    expect(labelled.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [text("Hi "), text("Ada L. (member_1)"), text(" in "), text("#Design")],
        },
      ],
    });
    expect(render(content).text).toBe("Hi @Ada Lovelace in Design");
  });

  it.each([
    ["smiling_face_with_sunglasses", "sunglasses", "😎"],
    ["party_popper", "tada", "🎉"],
    ["THUMBSUP", "+1", "👍"],
    ["star-struck", "star_struck", "🤩"],
  ])("renders emoji alias %s using Slack's canonical name %s", (name, canonical, character) => {
    const result = render(
      documentNode([paragraphNode([textNode("hi!"), { type: "emoji", attrs: { name } }])]),
    );

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [text("hi!"), { type: "emoji", name: canonical }],
        },
      ],
    });
    expect(result.text).toBe(`hi!${character}`);
  });

  it.each([false, true])("normalizes emoji aliases in titles with safeBlocks=%s", (safeBlocks) => {
    const result = tiptapToSlack({
      type: "posts",
      content: documentNode([
        paragraphNode([textNode("Hello"), { type: "emoji", attrs: { name: "party_popper" } }]),
      ]),
      title: documentNode([
        paragraphNode([{ type: "emoji", attrs: { name: "smiling_face_with_sunglasses" } }]),
      ]),
      viewUrl: VIEW_URL,
      safeBlocks,
    });

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            { type: "emoji", name: "sunglasses" },
            text("\n\n"),
            text("Hello"),
            { type: "emoji", name: "tada" },
          ],
        },
      ],
    });
    expect(result.text).toBe("😎\n\nHello🎉");
  });

  it("renders a person with a Slack user id as a real Slack mention", () => {
    const content = documentNode([
      paragraphNode([
        textNode("Over to "),
        personMentionNode("actor_grace", "Grace Hopper"),
        textNode(", cc "),
        personMentionNode("member_1", "Ada Lovelace"),
        textNode(" and "),
        personMentionNode("actor_forged", "Mallory"),
        textNode(" in "),
        circleMention,
        textNode(" <!channel> <@U999>"),
      ]),
    ]);
    const userIds: Record<string, string> = {
      actor_grace: "U0GRACE",
      actor_forged: "!channel",
      [circleMention.attrs?.id]: "U0CIRCLE",
    };
    const result = tiptapToSlack({
      type: "comments",
      content,
      viewUrl: VIEW_URL,
      mentionUser: ({ id }) => Option.fromNullable(userIds[id]),
    });

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            text("Over to "),
            { type: "user", user_id: "U0GRACE" },
            text(", cc "),
            text("@Ada Lovelace"),
            text(" and "),
            text("@Mallory"),
            text(" in "),
            text("Design"),
            text(" <!channel> <@U999>"),
          ],
        },
      ],
    });
    expect(result.text).toBe(
      "Over to <@U0GRACE>, cc @Ada Lovelace and @Mallory in Design &lt;!channel&gt; &lt;@U999&gt;",
    );
  });

  it("renders a Slack user group as a user group mention and an app as a user mention", () => {
    const content = documentNode([
      paragraphNode([
        personMentionNode("actor_oncall", "acme-oncall"),
        textNode(" and "),
        personMentionNode("actor_pager", "Pager"),
        textNode(", the site is down. cc "),
        personMentionNode("actor_forged", "Mallory"),
      ]),
    ]);
    const slackIds: Record<string, string> = {
      actor_oncall: "S0ONCALL",
      actor_pager: "U0PAGERBOT",
      actor_forged: "S0oops",
    };
    const result = tiptapToSlack({
      type: "comments",
      content,
      viewUrl: VIEW_URL,
      mentionUser: ({ id }) => Option.fromNullable(slackIds[id]),
    });

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            { type: "usergroup", usergroup_id: "S0ONCALL" },
            text(" and "),
            { type: "user", user_id: "U0PAGERBOT" },
            text(", the site is down. cc "),
            text("@Mallory"),
          ],
        },
      ],
    });
    expect(result.text).toBe(
      "<!subteam^S0ONCALL> and <@U0PAGERBOT>, the site is down. cc @Mallory",
    );
  });

  it("keeps a Slack mention bold in a title and never splits it when clipping the fallback", () => {
    const content = documentNode([
      paragraphNode([
        textNode("x".repeat(SLACK_FALLBACK_TEXT_CHARS - 18)),
        personMentionNode("actor_grace", "Grace Hopper"),
      ]),
    ]);
    const result = tiptapToSlack({
      type: "comments",
      title: documentNode([paragraphNode([personMentionNode("actor_grace", "Grace Hopper")])]),
      content,
      viewUrl: VIEW_URL,
      mentionUser: () => Option.some("U0GRACE"),
    });

    const [titleLine] = result.blocks[0]?.type === "rich_text" ? result.blocks[0].elements : [];

    expect(titleLine).toMatchObject({
      type: "rich_text_section",
      elements: expect.arrayContaining([
        { type: "user", user_id: "U0GRACE", style: { bold: true } },
        { type: "user", user_id: "U0GRACE" },
      ]),
    });
    expect(result.text.startsWith("<@U0GRACE>\n\nxxx")).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(SLACK_FALLBACK_TEXT_CHARS);
    expect(result.text.endsWith("x…")).toBe(true);
  });

  it("renders emoji by shortcode and custom emoji as text", () => {
    const result = render(
      documentNode([
        paragraphNode([
          { type: "emoji", attrs: { name: "grinning" } },
          textNode(" "),
          { type: "emoji", attrs: { name: "not_a_real_emoji_name" } },
          textNode(" "),
          { type: "customEmoji", attrs: { id: "emoji_1", name: "party" } },
        ]),
      ]),
    );

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            { type: "emoji", name: "grinning" },
            text(" "),
            text(":not_a_real_emoji_name:"),
            text(" "),
            text(":party:"),
          ],
        },
      ],
    });
    expect(result.text).toBe("😀 :not_a_real_emoji_name: :party:");
  });

  it("links images and files to the conversation when no resource carries them", () => {
    const result = render(documentNode([imageNode, fileNode]));

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "link", url: VIEW_URL, text: "image: Diagram" },
              text("\n\n"),
              { type: "link", url: VIEW_URL, text: "file: spec.pdf" },
            ],
          },
        ],
      },
    ]);
    expect(result.unsupportedNodes).toEqual([]);
  });

  it("renders an inline reference as a bold link with its source", () => {
    const result = render(
      documentNode([
        paragraphNode([
          textNode("See "),
          makeExternalReferenceNode({
            provider: "linear",
            identifier: "REI-123",
            url: "https://linear.app/acme/issue/REI-123/fix#comment-1",
            title: "Fix retries",
          }),
        ]),
      ]),
    );

    expect(result.blocks[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            text("See "),
            {
              type: "link",
              url: "https://linear.app/acme/issue/REI-123/fix#comment-1",
              text: "Fix retries",
              style: { bold: true },
            },
            text(" · Linear issue REI-123"),
          ],
        },
      ],
    });
  });

  it("collapses unknown nodes into one line, drops placeholders and flags the footer", () => {
    const result = render(
      documentNode([
        {
          type: "details",
          content: [
            { type: "detailsSummary", content: [textNode("Why")] },
            { type: "detailsContent", content: [paragraphNode([textNode("Because")])] },
          ],
        },
        { type: "imagePlaceholder", attrs: { id: "p1" } },
        paragraphNode([textNode("At "), { type: "videoMoment", attrs: { timeMs: 1000 } }]),
      ]),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [text("· Details"), text("\n\n"), text("At "), text("[Video moment]")],
          },
        ],
      },
      LOSSY_FOOTER,
    ]);
    expect(result.unsupportedNodes).toEqual(["details", "videoMoment"]);
    expect(result.truncated).toBe(false);
  });

  it("renders a delivered poll as its question and options", () => {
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

    const result = render(
      sanitizeSharedDocument(
        { teamId: null, sharedIds: HashSet.empty<string>(), calls: HashMap.empty() },
        documentNode([poll]),
      ),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          section("Which day do we launch?"),
          {
            type: "rich_text_list",
            style: "bullet",
            indent: 0,
            elements: [section("Thursday"), section("Friday")],
          },
        ],
      },
    ]);
    expect(result.text).toBe("Which day do we launch?\n• Thursday\n• Friday");
    expect(result.unsupportedNodes).toEqual([]);
  });

  it("renders the first table as a native table and later ones as aligned text", () => {
    const table = tableNode(
      [tableCell("tableHeader", "Owner"), tableCell("tableHeader", "Plan")],
      [tableCell("tableCell", "Fabia"), tableCell("tableCell", "Ship Thursday")],
      [tableCell("tableCell", "Bo"), tableCell("tableCell", "")],
    );
    const grid = [
      "Owner | Plan",
      `${"-".repeat(5)}-+-${"-".repeat(13)}`,
      "Fabia | Ship Thursday",
      "Bo    |",
    ].join("\n");
    const header = (value: string) => ({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [{ type: "text", text: value, style: { bold: true } }],
        },
      ],
    });
    const cell = (value: string) => ({ type: "raw_text", text: value });

    const result = render(documentNode([table, table]));

    expect(result.blocks).toEqual([
      {
        type: "table",
        column_settings: [{ is_wrapped: true }, { is_wrapped: true }],
        rows: [
          [header("Owner"), header("Plan")],
          [cell("Fabia"), cell("Ship Thursday")],
          [cell("Bo"), cell(" ")],
        ],
      },
      preformatted(grid),
    ]);
    expect(result.text).toBe(`${grid}\n${grid}`);
    expect(result.unsupportedNodes).toEqual([]);
  });

  it("fills empty native table cells, header ones included, with a space", () => {
    const result = render(
      documentNode([
        tableNode(
          [tableCell("tableHeader", "Owner"), tableCell("tableHeader", "")],
          [tableCell("tableCell", ""), tableCell("tableCell", "Ship Thursday")],
        ),
      ]),
    );

    expect(result.blocks[0]).toEqual({
      type: "table",
      column_settings: [{ is_wrapped: true }, { is_wrapped: true }],
      rows: [
        [
          {
            type: "rich_text",
            elements: [
              {
                type: "rich_text_section",
                elements: [{ type: "text", text: "Owner", style: { bold: true } }],
              },
            ],
          },
          { type: "raw_text", text: " " },
        ],
        [
          { type: "raw_text", text: " " },
          { type: "raw_text", text: "Ship Thursday" },
        ],
      ],
    });
  });

  it("clips long cells and caps long tables in plain blocks, flagging the footer", () => {
    const long = "x".repeat(SLACK_TABLE_CELL_MAX_CHARS + 20);
    const rows = Array.from({ length: SLACK_TABLE_MAX_ROWS + 2 }, (_, index) => [
      tableCell("tableCell", index === 0 ? long : `row ${index}`),
    ]);

    const result = tiptapToSlack({
      type: "posts",
      content: documentNode([tableNode(...rows)]),
      viewUrl: VIEW_URL,
      safeBlocks: true,
    });
    const lines = result.text.split("\n");

    expect(lines[0]).toContain(`${"x".repeat(SLACK_TABLE_CELL_MAX_CHARS - 1)}…`);
    expect(lines[0]).not.toContain("x".repeat(SLACK_TABLE_CELL_MAX_CHARS));
    expect(lines).toHaveLength(SLACK_TABLE_MAX_ROWS + 1);
    expect(lines.at(-1)).toContain("… 2 more rows");
    expect(result.unsupportedNodes).toEqual(["table"]);
    expect(result.blocks.at(-1)).toEqual(LOSSY_FOOTER);
  });

  it("drops a table with no text", () => {
    expect(render(documentNode([tableNode([tableCell("tableCell", "")])])).blocks).toEqual([
      { type: "rich_text", elements: [section("(empty)")] },
    ]);
  });

  it("renders a quote from a call without its call card as a captioned quote", () => {
    const summaryQuote: JSONContent = {
      type: "quote",
      attrs: {
        source: {
          kind: "callSummary",
          id: "call_board",
          postId: "post_launch",
          teamSlug: "launch",
          target: { _tag: "overview" },
        },
        anchor: { exact: "Northwind", prefix: "", suffix: "", start: 0 },
      },
      content: [paragraphNode([textNode("Northwind quoted 18 per seat")])],
    };

    const result = render(
      sanitizeSharedDocument(
        {
          teamId: null,
          sharedIds: HashSet.empty<string>(),
          calls: HashMap.make([
            "call_board",
            { callId: "call_board", postId: "post_launch", teamSlug: "launch", title: null },
          ]),
        },
        documentNode([summaryQuote]),
      ),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_quote",
            elements: [text("Quoting the call summary:\n"), text("Northwind quoted 18 per seat")],
          },
        ],
      },
    ]);
  });

  it("renders a delivered live embed as a card with its provider thumbnail", () => {
    const result = render(
      sanitizeSharedDocument(
        { teamId: null, sharedIds: HashSet.empty<string>(), calls: HashMap.empty() },
        documentNode([embedBlock]),
      ),
    );

    expect(result.blocks).toEqual([
      { type: "context", elements: [{ type: "mrkdwn", text: "YouTube" }] },
      {
        type: "section",
        text: { type: "mrkdwn", text: `*<${YOUTUBE_URL}|Launch demo>*` },
        accessory: {
          type: "image",
          image_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
          alt_text: "Thumbnail for Launch demo",
        },
      },
    ]);
    expect(result.text).toBe("YouTube: Launch demo");
    expect(result.unsupportedNodes).toEqual([]);
  });

  it("folds dividers into the text once the block budget runs out, keeping every line", () => {
    const result = render(
      documentNode(
        Array.from({ length: 60 }, (_, index) => [
          paragraphNode([textNode(`Paragraph ${index}`)]),
          { type: "horizontalRule" },
        ]).flat(),
      ),
    );
    const last = result.blocks.at(-1);

    expect(result.truncated).toBe(false);
    expect(result.blocks).toHaveLength(SLACK_MAX_BLOCKS - 1);
    expect(result.blocks.filter(({ type }) => type === "divider").length).toBeGreaterThan(0);
    expect(JSON.stringify(last)).toContain("···");
    expect(result.text).toContain("Paragraph 59");
  });

  it("clips text past the character limit", () => {
    const result = render(textDocument(["a".repeat(5000), "b".repeat(5000), "c".repeat(5000)]));
    const [first] = result.blocks;

    expect(result.truncated).toBe(true);
    expect(result.blocks).toHaveLength(2);
    expect(first).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [
            text("a".repeat(5000)),
            text("\n\n"),
            text("b".repeat(5000)),
            text("\n\n"),
            text(`${"c".repeat(SLACK_MAX_TEXT_CHARS - 10_005)}…`),
          ],
        },
      ],
    });
    expect(result.text).toHaveLength(SLACK_FALLBACK_TEXT_CHARS);
    expect(result.text.endsWith("…")).toBe(true);
    expect(result.blocks.at(-1)).toEqual(LOSSY_FOOTER);
  });

  it("renders an empty document as a single placeholder section", () => {
    expect(render(documentNode())).toEqual({
      text: "(empty)",
      blocks: [{ type: "rich_text", elements: [section("(empty)")] }],
      truncated: false,
      unsupportedNodes: [],
    });
  });

  it("puts the title first as a bold line of the opening run", () => {
    const result = render(
      textDocument("Body"),
      documentNode([paragraphNode([textNode("Launch plan")])]),
    );

    expect(result.blocks).toEqual([
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "text", text: "Launch plan", style: { bold: true } },
              text("\n\n"),
              text("Body"),
            ],
          },
        ],
      },
    ]);
    expect(result.text).toBe("Launch plan\n\nBody");
  });

  it("escapes mrkdwn control characters in the fallback text and lossy footer", () => {
    const result = tiptapToSlack({
      type: "comments",
      content: documentNode([
        paragraphNode([textNode("a & b <c> d"), { type: "videoMoment", attrs: { timeMs: 1000 } }]),
      ]),
      viewUrl: "https://app.test/v?a=1&b=2",
    });

    expect(result.text).toContain("a &amp; b &lt;c&gt; d");
    expect(result.blocks.at(-1)).toEqual({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: "Some of this only renders in Reintersect · <https://app.test/v?a=1&amp;b=2|View in full>",
        },
      ],
    });
  });
});
