import { lex, parseBlocks, parseIncompleteMarkdown } from "svelte-streamdown";
import { describe, expect, it } from "vitest";
import { AGENT_MARKDOWN_EXTENSIONS } from "./inlineTagExtension";

interface MdxSummary {
  tagName: string;
  attributes: Record<string, string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const collectMdx = (value: unknown): MdxSummary[] => {
  if (Array.isArray(value)) return value.flatMap(collectMdx);
  if (!isRecord(value)) return [];

  const nested = Object.values(value).flatMap(collectMdx);

  return value.type === "mdx"
    ? [
        {
          tagName: String(value.tagName),
          attributes: (value.attributes ?? {}) as Record<string, string>,
        },
        ...nested,
      ]
    : nested;
};

const renderedBlocks = (markdown: string) =>
  parseBlocks(markdown, AGENT_MARKDOWN_EXTENSIONS).map((block) =>
    parseIncompleteMarkdown(block.trim()),
  );

const tokenize = (markdown: string) =>
  renderedBlocks(markdown).flatMap((block) => lex(block, AGENT_MARKDOWN_EXTENSIONS));

const mentionsIn = (markdown: string) =>
  collectMdx(tokenize(markdown)).filter(({ tagName }) => tagName === "Mention");

describe("AGENT_MARKDOWN_EXTENSIONS", () => {
  it("tokenizes a mention in the middle of a sentence", () => {
    expect(mentionsIn('Ask in <Mention type="circle" id="01JC" /> for details.')).toEqual([
      { tagName: "Mention", attributes: { type: "circle", id: "01JC" } },
    ]);
  });

  it("keeps surrounding sentence text in the same paragraph", () => {
    const [paragraph] = tokenize('Ask in <Mention type="circle" id="01JC" /> for details.');

    expect(paragraph?.type).toBe("paragraph");
    expect(tokenize('Ask in <Mention type="circle" id="01JC" /> for details.')).toHaveLength(1);
  });

  it("tokenizes a mention nested in strong emphasis", () => {
    expect(mentionsIn('- **hi <Mention type="person" id="01JP" />** ok')).toEqual([
      { tagName: "Mention", attributes: { type: "person", id: "01JP" } },
    ]);
  });

  it("tokenizes a mention inside link text", () => {
    expect(
      mentionsIn('[see <Mention type="circle" slug="design" />](https://example.com)'),
    ).toEqual([{ tagName: "Mention", attributes: { type: "circle", slug: "design" } }]);
  });

  it("tokenizes a mention inside a table cell", () => {
    expect(
      mentionsIn('| a | b |\n| - | - |\n| <Mention type="conversation" id="01JT" /> | y |'),
    ).toEqual([{ tagName: "Mention", attributes: { type: "conversation", id: "01JT" } }]);
  });

  it("tokenizes a mention that sits alone on its own line", () => {
    expect(mentionsIn('<Mention type="circle" id="01JC" />')).toEqual([
      { tagName: "Mention", attributes: { type: "circle", id: "01JC" } },
    ]);
  });

  it("tokenizes every mention in a multi-mention paragraph", () => {
    expect(
      mentionsIn('<Mention type="circle" id="01JC" /> and <Mention type="person" id="01JP" />'),
    ).toEqual([
      { tagName: "Mention", attributes: { type: "circle", id: "01JC" } },
      { tagName: "Mention", attributes: { type: "person", id: "01JP" } },
    ]);
  });

  it("captures an unrecognized type so the renderer can decide", () => {
    expect(mentionsIn('go to <Mention type="workspace" id="01JX" />')).toEqual([
      { tagName: "Mention", attributes: { type: "workspace", id: "01JX" } },
    ]);
  });

  it("captures the label attribute without rendering responsibility", () => {
    expect(mentionsIn('hi <Mention type="person" id="01JP" label="Fabia" />')).toEqual([
      { tagName: "Mention", attributes: { type: "person", id: "01JP", label: "Fabia" } },
    ]);
  });

  it("ignores inline tags outside the allowlist", () => {
    expect(collectMdx(tokenize('look at <Sparkles title="x" /> now'))).toEqual([]);
  });

  it("tokenizes badge and kbd tags mid-sentence", () => {
    expect(collectMdx(tokenize('Staging is <Badge label="green" /> now.'))).toEqual([
      { tagName: "Badge", attributes: { label: "green" } },
    ]);
    expect(collectMdx(tokenize('Press <Kbd keys="mod+K" /> to search.'))).toEqual([
      { tagName: "Kbd", attributes: { keys: "mod+K" } },
    ]);
  });

  it("tokenizes a video moment mid-sentence", () => {
    expect(
      collectMdx(tokenize('See <VideoMoment assetId="a1" time="83" label="intro" /> now')),
    ).toEqual([
      { tagName: "VideoMoment", attributes: { assetId: "a1", time: "83", label: "intro" } },
    ]);
  });

  it("tokenizes different inline tags mixed in one paragraph", () => {
    expect(
      collectMdx(
        tokenize('Ask <Mention type="person" id="01JP" /> and press <Kbd keys="mod+K" />.'),
      ),
    ).toEqual([
      { tagName: "Mention", attributes: { type: "person", id: "01JP" } },
      { tagName: "Kbd", attributes: { keys: "mod+K" } },
    ]);
  });

  it("hides a partial mention tag while it streams in", () => {
    const partials = [
      'Ask in <Mention type="circ',
      'Ask in <Mention type="circle" id="01JC"',
      'Ask in <Mention type="circle" id="01JC" /',
    ];

    for (const partial of partials) {
      expect(mentionsIn(partial)).toEqual([]);
      expect(renderedBlocks(partial).join("")).not.toContain("Mention");
    }
  });

  it("tokenizes the mention once the streamed tag closes", () => {
    expect(mentionsIn('Ask in <Mention type="circle" id="01JC" />')).toEqual([
      { tagName: "Mention", attributes: { type: "circle", id: "01JC" } },
    ]);
  });
});
