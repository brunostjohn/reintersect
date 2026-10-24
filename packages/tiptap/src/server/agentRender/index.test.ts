import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { renderAgentDocument } from "./index.ts";

interface Mark {
  readonly type: string;
  readonly attrs?: Record<string, unknown>;
}

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (value: string, ...marks: Mark[]): JSONContent => ({
  type: "text",
  text: value,
  marks,
});
const listItem = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const heading = (level: number, value: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});
const codeBlock = (code: string, language: string | null = null): JSONContent => ({
  type: "codeBlock",
  attrs: { language },
  content: [text(code)],
});
const mention = (itemType: string, id: string, label: string): JSONContent => ({
  type: "mention",
  attrs: { id, itemType, text: label },
});

const cellOf =
  (type: "tableHeader" | "tableCell") =>
  (content: JSONContent[]): JSONContent => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
    content: [paragraph(...content)],
  });

const th = cellOf("tableHeader");
const td = cellOf("tableCell");
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const table = (...rows: JSONContent[]): JSONContent => ({ type: "table", content: rows });

const BOLD = { type: "bold" };
const ITALIC = { type: "italic" };
const STRIKE = { type: "strike" };
const CODE = { type: "code" };
const link = (href: string) => ({ type: "link", attrs: { href } });

const render = (...content: JSONContent[]) => renderAgentDocument(doc(...content));

describe("renderAgentDocument marks", () => {
  it("renders bold, italic, strike and inline code", () => {
    expect(
      render(
        paragraph(
          text("a "),
          text("b", BOLD),
          text(" "),
          text("c", ITALIC),
          text(" "),
          text("d", STRIKE),
          text(" "),
          text("e", CODE),
        ),
      ),
    ).toBe("a **b** _c_ ~~d~~ `e`");
  });

  it("merges adjacent runs that share a mark", () => {
    expect(
      render(paragraph(text("Hello ", BOLD), text("world", BOLD, ITALIC), text(" again"))),
    ).toBe("**Hello _world_** again");
  });

  it("moves a trailing space outside the closing delimiter", () => {
    expect(render(paragraph(text("bold ", BOLD), text("plain")))).toBe("**bold** plain");
  });

  it("keeps link URLs as markdown links", () => {
    expect(
      render(paragraph(text("Read "), text("the docs", link("https://a.test/docs")), text("."))),
    ).toBe("Read [the docs](https://a.test/docs).");
  });

  it("writes the bare URL when the link label is the URL", () => {
    expect(render(paragraph(text("https://a.test", link("https://a.test"))))).toBe(
      "https://a.test",
    );
  });

  it("keeps formatting inside a link", () => {
    expect(render(paragraph(text("bold link", BOLD, link("https://a.test"))))).toBe(
      "[**bold link**](https://a.test)",
    );
  });

  it("uses a double backtick when inline code contains a backtick", () => {
    expect(render(paragraph(text("a`b", CODE)))).toBe("``a`b``");
  });

  it("renders a hard break as a newline and closes marks around it", () => {
    expect(render(paragraph(text("first"), { type: "hardBreak" }, text("second")))).toBe(
      "first\nsecond",
    );
    expect(render(paragraph(text("one", BOLD), { type: "hardBreak" }, text("two", BOLD)))).toBe(
      "**one**\n**two**",
    );
  });
});

describe("renderAgentDocument blocks", () => {
  it("returns an empty string for an empty document", () => {
    expect(render()).toBe("");
    expect(render(paragraph())).toBe("");
  });

  it("joins paragraphs with a blank line", () => {
    expect(render(paragraph(text("first")), paragraph(text("second")))).toBe("first\n\nsecond");
  });

  it("renders headings by level", () => {
    expect(render(heading(1, "Title"), heading(3, "Details"))).toBe("# Title\n\n### Details");
  });

  it("renders a code fence with its language", () => {
    expect(render(codeBlock("const a = 1;\nconst b = 2;", "ts"))).toBe(
      "```ts\nconst a = 1;\nconst b = 2;\n```",
    );
    expect(render(codeBlock("plain"))).toBe("```\nplain\n```");
  });

  it("lengthens the fence when the code contains one", () => {
    expect(render(codeBlock("```inner```"))).toBe("````\n```inner```\n````");
  });

  it("renders a blockquote as quoted lines kept apart from the author's text", () => {
    expect(
      render(
        paragraph(text("I said")),
        {
          type: "blockquote",
          content: [paragraph(text("quoted line")), paragraph(text("second"))],
        },
        paragraph(text("after")),
      ),
    ).toBe("I said\n\n> quoted line\n>\n> second\n\nafter");
  });

  it("renders bullet and ordered lists", () => {
    expect(
      render({
        type: "bulletList",
        content: [listItem(paragraph(text("alpha"))), listItem(paragraph(text("beta")))],
      }),
    ).toBe("- alpha\n- beta");
    expect(
      render({
        type: "orderedList",
        attrs: { start: 3 },
        content: [listItem(paragraph(text("third"))), listItem(paragraph(text("fourth")))],
      }),
    ).toBe("3. third\n4. fourth");
  });

  it("indents nested lists under their parent item", () => {
    expect(
      render({
        type: "orderedList",
        content: [
          listItem(paragraph(text("outer")), {
            type: "bulletList",
            content: [listItem(paragraph(text("inner")))],
          }),
        ],
      }),
    ).toBe("1. outer\n   - inner");
  });

  it("renders a table as GFM with inline tokens in its cells", () => {
    expect(
      render(
        paragraph(text("Intro")),
        table(
          row(th([text("Owner")]), th([text("Link")])),
          row(
            td([mention("person", "01JPERSON", "Fabia")]),
            td([text("docs", link("https://a.test"))]),
          ),
        ),
        paragraph(text("Outro")),
      ),
    ).toBe(
      [
        "Intro",
        "",
        "| Owner | Link |",
        "| --- | --- |",
        '| <Mention type="person" id="01JPERSON" label="Fabia" /> | [docs](https://a.test) |',
        "",
        "Outro",
      ].join("\n"),
    );
  });

  it("renders a horizontal rule", () => {
    expect(render(paragraph(text("a")), { type: "horizontalRule" }, paragraph(text("b")))).toBe(
      "a\n\n---\n\nb",
    );
  });
});

describe("renderAgentDocument inline atoms", () => {
  it("encodes mentions as tags and app mentions as plain text", () => {
    expect(
      render(
        paragraph(
          text("see "),
          mention("post", "01JPOST", "Onboarding"),
          text(" with "),
          mention("person", "01JPERSON", "Fabia"),
          text(" and "),
          mention("app", "install_1", "Acme Deploys"),
        ),
      ),
    ).toBe(
      'see <Mention type="conversation" id="01JPOST" label="Onboarding" /> with <Mention type="person" id="01JPERSON" label="Fabia" /> and @Acme Deploys',
    );
  });

  it("falls back to the mention label when the item type is unknown or malformed", () => {
    expect(render(paragraph(mention("workspace", "01JX", "@Rei")))).toBe("@Rei");
    expect(
      render(paragraph({ type: "mention", attrs: { id: null, itemType: null, text: "@Ghost" } })),
    ).toBe("@Ghost");
  });

  it("escapes mention labels", () => {
    expect(render(paragraph(mention("circle", "01JCIRCLE", 'The "Design" & <Team>')))).toBe(
      '<Mention type="circle" id="01JCIRCLE" label="The &quot;Design&quot; &amp; &lt;Team&gt;" />',
    );
  });

  it("renders emoji and custom emoji as shortcodes", () => {
    expect(
      render(
        paragraph(text("nice "), { type: "emoji", attrs: { name: "smile" } }, text(" "), {
          type: "customEmoji",
          attrs: { id: "emoji-1", name: "party" },
        }),
      ),
    ).toBe("nice :smile: :party:");
  });
});

describe("renderAgentDocument unknown nodes", () => {
  it("renders the text of unknown block nodes", () => {
    expect(
      render({
        type: "details",
        content: [
          { type: "detailsSummary", content: [text("Summary")] },
          { type: "detailsContent", content: [paragraph(text("Body"))] },
        ],
      }),
    ).toBe("Summary\n\nBody");
  });

  it("renders the text of unknown inline nodes", () => {
    expect(
      render(paragraph(text("a "), { type: "sparkle", content: [text("shiny")] }, text(" b"))),
    ).toBe("a shiny b");
  });

  it("skips nodes with no text and never throws on missing attrs", () => {
    expect(
      render(
        { type: "imagePlaceholder", attrs: { id: "upload-1", title: "photo.png" } },
        { type: "mystery" },
        { type: "heading" },
        { type: "codeBlock" },
        { type: "image" },
        paragraph(text("kept")),
      ),
    ).toBe("kept");
  });
});
