import { Node } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { describe, expect, it } from "vitest";

const marker = (owner: string) =>
  Node.create({
    name: "marker",
    markdownTokenizer: {
      name: "marker",
      level: "block",
      start: "~marker~",
      tokenize: (source) =>
        source.startsWith("~marker~") ? { type: "marker", raw: "~marker~" } : undefined,
    },
    parseMarkdown: () => ({ type: "marker", attrs: { owner } }),
  });

describe("Markdown parser isolation", () => {
  it("does not retain another editor's tokenizers in an existing parser", () => {
    const first = new MarkdownManager({ extensions: [marker("first")] });
    const tokenizerCount = first.instance.defaults.extensions?.block?.length;
    const later = Array.from(
      { length: 20 },
      (_, index) => new MarkdownManager({ extensions: [marker(String(index))] }),
    );

    expect(first.instance.defaults.extensions?.block).toHaveLength(tokenizerCount ?? 0);
    expect(later.every((manager) => manager.instance !== first.instance)).toBe(true);
  });

  it("parses each editor's custom syntax with its own lexer defaults", () => {
    const first = new MarkdownManager({ extensions: [marker("first")] });
    const second = new MarkdownManager({ extensions: [] });

    expect(first.parse("~marker~")).toEqual({
      type: "doc",
      content: [{ type: "marker", attrs: { owner: "first" } }],
    });
    expect(first.instance.lexer("~marker~")[0]?.type).toBe("marker");
    expect(second.instance.lexer("~marker~")[0]?.type).toBe("paragraph");
  });

  it("uses an explicitly supplied parser and its options", () => {
    const parser = new MarkdownManager({ extensions: [] }).instance;
    const manager = new MarkdownManager({
      marked: parser,
      markedOptions: { gfm: false },
      extensions: [marker("supplied")],
    });

    expect(manager.instance).toBe(parser);
    expect(manager.parse("~marker~")).toEqual({
      type: "doc",
      content: [{ type: "marker", attrs: { owner: "supplied" } }],
    });
    expect(parser.defaults.gfm).toBe(false);
  });
});
