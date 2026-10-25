import { AGENT_MDX_CATALOG } from "@reintersect/background-jobs/ai/markdown";
import { lex, parseBlocks, parseIncompleteMarkdown } from "svelte-streamdown/parser";
import { describe, expect, it } from "vitest";
import { AGENT_MARKDOWN_EXTENSIONS } from "./inlineTagExtension";
import { MarkdownParser } from "./markdownParser";

const parseOriginal = (content: string) =>
  parseBlocks(content, AGENT_MARKDOWN_EXTENSIONS).map((block) =>
    lex(parseIncompleteMarkdown(block.trim()), AGENT_MARKDOWN_EXTENSIONS),
  );

const cases = [
  "# Heading\n\nA [link](https://example.com) with **strong**, `code` and $x + y$.",
  "| Svelte 4 | Svelte 5 |\n| --- | --- |\n| let count = 0 | `let count = $state(0)` |",
  "A table starts here\n---\n\n> quotation\n\n- item one\n- item two",
  "Reference[^first].\n\n[^first]: Footnote with **formatting**.",
  "```ts\nconst example = 42;\n```\n\nThe sum $x + y",
  ...AGENT_MDX_CATALOG.map(({ example }) => example),
];

describe("MarkdownParser", () => {
  it.each(cases)("preserves existing tokenization and structured-clone safety: %s", (content) => {
    const patch = new MarkdownParser().parse(content);
    const tokens = patch.changes.map((change) => change.tokens);

    expect(tokens).toEqual(parseOriginal(content));
    expect(structuredClone(tokens)).toEqual(tokens);
  });

  it("sends only changed blocks during appends and preserves final parse semantics", () => {
    const parser = new MarkdownParser();
    const prefix = "# Stable heading\n\nStable paragraph.\n\n";
    const initial = parser.parse(`${prefix}A table`);
    const next = parser.parse(`${prefix}A table\n---\n\nDone.`);
    const tokens = initial.changes.map((change) => change.tokens);

    for (const change of next.changes) tokens[change.index] = change.tokens;

    expect(next.changes.every((change) => change.index >= 2)).toBe(true);
    expect(tokens).toEqual(parseOriginal(`${prefix}A table\n---\n\nDone.`));
    expect(parser.parse(`${prefix}A table\n---\n\nDone.`).changes).toEqual([]);
  });

  it("handles replacement, truncation, and empty content", () => {
    const parser = new MarkdownParser();

    parser.parse("# One\n\nTwo\n\nThree");

    const replacement = parser.parse("# Different");

    expect(replacement.length).toBe(1);
    expect(replacement.changes.map((change) => change.tokens)).toEqual(
      parseOriginal("# Different"),
    );
    expect(parser.parse("")).toEqual({ length: 0, changes: [] });
  });

  it("retains a complete one MiB unfinished block without introducing boundaries", () => {
    const content = "Synthetic reasoning remains complete. ".repeat(30_000).slice(0, 1_048_576);
    const patch = new MarkdownParser().parse(content);

    expect(patch.length).toBe(1);
    expect(patch.changes[0]?.tokens[0]).toMatchObject({ raw: content });
    expect(patch.changes.map((change) => change.tokens)).toEqual(parseOriginal(content));
  });
});

type Token = { type: string; text?: string; tokens?: Token[] };

const parseTokens = (content: string) =>
  new MarkdownParser().parse(content).changes.flatMap((change) => change.tokens as Token[]);

const findTokens = (tokens: Token[], type: string): Token[] =>
  tokens.flatMap((token) => [
    ...(token.type === type ? [token] : []),
    ...findTokens(token.tokens ?? [], type),
  ]);

describe("list items", () => {
  it("hold their text as paragraphs, like rich-text list items", () => {
    const items = findTokens(
      parseTokens("3. **Graph.** The answer, unchanged.\n4. Next step\n   a. nested detail"),
      "list_item",
    );

    expect(items.map((item) => item.tokens?.map((token) => token.type))).toEqual([
      ["paragraph"],
      ["paragraph", "list"],
      ["paragraph"],
    ]);
  });

  it("keep task text inline beside its checkbox", () => {
    const [item] = findTokens(parseTokens("- [ ] Ship the fix"), "list_item");

    expect(item?.tokens?.map((token) => token.type)).toEqual(["text"]);
  });
});

describe("inline math", () => {
  const mathIn = (content: string) =>
    findTokens(parseTokens(content), "math").map((token) => token.text);

  it.each([
    "Svelte 5 replaces stores with $state",
    "Check the $effect's re-plan comparisons since the values converge",
    "Check the $effect's re-plan comparisons even if state lags $state",
    "Paths like $HOME/$USER and runes like $state/$derived",
    "Plans cost $5 to $10 a seat",
  ])("leaves dollar-prefixed names and prices as text: %s", (content) => {
    expect(mathIn(content)).toEqual([]);
  });

  it("still renders closed math and completes math that is still streaming", () => {
    expect(mathIn("Inline $x^2$ and $$\\frac{a}{b}$$ math")).toEqual(["x^2", "\\frac{a}{b}"]);
    expect(mathIn("The sum $x + y")).toEqual(["x + y"]);
    expect(mathIn("The sum $x + ")).toEqual(["x +"]);
  });
});
