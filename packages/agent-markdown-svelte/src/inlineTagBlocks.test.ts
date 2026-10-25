import { describe, expect, it } from "vitest";
import { MarkdownParser } from "./markdownParser";

type Shape = string | { readonly [type: string]: ReadonlyArray<Shape> };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const shapeOf = (value: unknown): Shape => {
  if (!isRecord(value)) return "?";
  if (value.type === "mdx" && value.selfClosing === true) return `<${String(value.tagName)}>`;
  if (value.type === "text" && !Array.isArray(value.tokens)) return String(value.text);

  return { [String(value.type)]: Array.isArray(value.tokens) ? value.tokens.map(shapeOf) : [] };
};

const blocksOf = (markdown: string) =>
  new MarkdownParser().parse(markdown).changes.map(({ tokens }) => tokens.map(shapeOf));

const PERSON = '<Mention type="person" id="01JP" />';

const CIRCLE = '<Mention type="circle" id="01JC" />';

const CITE = '<Cite url="https://example.com/source" />';

describe("inline tags in agent markdown", () => {
  it("keeps a paragraph that starts with a mention in one paragraph", () => {
    expect(blocksOf(`${PERSON} traced the stall to the **sweep**.`)).toEqual([
      [{ paragraph: ["<Mention>", " traced the stall to the ", { strong: ["sweep"] }, "."] }],
    ]);
  });

  it("keeps a mention in the middle or at the end of a paragraph", () => {
    expect(blocksOf(`Ask ${CIRCLE} before shipping.\n\nFixed by ${PERSON}`)).toEqual([
      [{ paragraph: ["Ask ", "<Mention>", " before shipping."] }],
      [{ paragraph: ["Fixed by ", "<Mention>"] }],
    ]);
  });

  it("keeps a run of leading inline tags with the sentence that follows", () => {
    expect(blocksOf(`${PERSON}${CITE} confirmed it on Monday.`)).toEqual([
      [{ paragraph: ["<Mention>", "<Cite>", " confirmed it on Monday."] }],
    ]);
    expect(blocksOf('<Badge label="paused" /> until the incident closes.')).toEqual([
      [{ paragraph: ["<Badge>", " until the incident closes."] }],
    ]);
  });

  it("joins a mention and the next line into one paragraph with a soft break", () => {
    expect(blocksOf(`${PERSON}\ntraced the stall.`)).toEqual([
      [{ paragraph: ["<Mention>", "\n", "traced the stall."] }],
    ]);
  });

  it("wraps a mention on its own line in its own paragraph", () => {
    expect(blocksOf(`${PERSON}\n\nThe next paragraph.`)).toEqual([
      [{ paragraph: ["<Mention>"] }],
      [{ paragraph: ["The next paragraph."] }],
    ]);
  });

  it("keeps a mention before a heading as its own paragraph above the heading", () => {
    expect(blocksOf(`${PERSON}\n## Next steps`)).toEqual([
      [{ paragraph: ["<Mention>"] }, { heading: ["Next steps"] }],
    ]);
  });

  it("keeps a list item that starts with a mention in one line", () => {
    expect(blocksOf(`- ${PERSON} owns the rollout\n- ${CIRCLE} reviews it`)).toEqual([
      [
        {
          list: [
            { list_item: [{ paragraph: ["<Mention>", " owns the rollout"] }] },
            { list_item: [{ paragraph: ["<Mention>", " reviews it"] }] },
          ],
        },
      ],
    ]);
  });

  it("keeps a callout line that starts with a mention in one paragraph", () => {
    expect(blocksOf(`<Callout type="info">\n${PERSON} fixed it.\n</Callout>`)).toEqual([
      [{ mdx: [{ paragraph: ["<Mention>", " fixed it."] }] }],
    ]);
  });

  it("keeps the text of a quote that starts with a mention", () => {
    expect(blocksOf(`> ${PERSON} said it was safe.`)).toEqual([
      [{ blockquote: [{ paragraph: ["<Mention>", " said it was safe."] }] }],
    ]);
  });

  it("keeps block tags as blocks of their own", () => {
    expect(
      blocksOf(
        [
          '<Image assetId="a1" alt="Trace" />',
          "",
          "Two captures:",
          "",
          '<Gallery>\n<Image assetId="a1" />\n<Image assetId="a2" />\n</Gallery>',
          "",
          '<Video assetId="v1" />',
        ].join("\n"),
      ),
    ).toEqual([
      ["<Image>"],
      [{ paragraph: ["Two captures:"] }],
      [{ mdx: ["<Image>", "<Image>"] }],
      ["<Video>"],
    ]);
  });

  it("keeps a block tag apart from an inline tag that follows it", () => {
    expect(blocksOf(`<Image assetId="a1" />\n${PERSON} took this one.`)).toEqual([
      ["<Image>"],
      [{ paragraph: ["<Mention>", " took this one."] }],
    ]);
  });

  it("keeps the mention in its paragraph while the sentence streams in", () => {
    const parser = new MarkdownParser();

    parser.parse(PERSON);
    parser.parse(`${PERSON} traced`);

    const patch = parser.parse(`${PERSON} traced the stall.\n\nNext.`);

    expect(patch.length).toBe(2);
    expect(structuredClone(patch.changes)).toEqual(patch.changes);
    expect(patch.changes.map(({ tokens }) => tokens.map(shapeOf))).toEqual([
      [{ paragraph: ["<Mention>", " traced the stall."] }],
      [{ paragraph: ["Next."] }],
    ]);
  });
});
