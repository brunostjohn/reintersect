/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { lexAgentMarkdown } from "./lexer";
import { createStreamLexer } from "./streamLexer";

const FIXTURES: Readonly<Record<string, string>> = {
  reply:
    "## Summary\n\nThe deploy paused because **the queue backed up**, see [the runbook](https://example.com/runbook) and `apps/backend`.\n\n- Owner is set\n- Status reads `ready`\n\n### Details\n\n| Service | Status |\n| --- | --- |\n| backend | green |\n\n```ts\nconst answer = (value: number) => value * 2;\n```\n\nNext we retry with a smaller batch.",
  looseList:
    "Intro.\n\n1. First\n2. Second\n\n\n3. Third after blanks\n\n   continued inside three\n\n4. Fourth\n\nAfter the list.\n\n- a\n- b\n\n* star\n\n1",
  setext: "Title line\n===\n\nAnother title\nover two lines\n---\n\npara\n\n---\n\nend",
  table: "Before\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nAfter.\n\n| x |\n|---|\n| y |",
  fences:
    "Code:\n\n```tsx\nconst a = <Foo />;\n$$ not math $$\n```\n\nAfter.\n\n    indented\n\n    more indented\n\n~~~\nunclosed",
  mdx: 'Lead.\n\n<Callout title="Heads up">\nInside.\n\nSecond inside.\n\n- list inside\n</Callout>\n\nAfter.\n\nTail with <Badge label="x" /> inline.\n\nIntro line\n<Callout title="x">Text continues\nmore\n</Callout>\n\nEnd.',
  math: "Energy:\n\n$$\nE = mc^2\n\nwith a blank line\n$$\n\nInline $x^2$ and $5.00.\n\n$$ a + b $$\n\nDone.",
  definitions:
    "See [the docs][docs].\n\nMiddle.\n\n[docs]: https://example.com/docs\n\nUses [docs] again.",
  clippedParagraphMerge: "[ref] link\n    - dash\n| --- | --- |\n\n- [ ] task\n\n```\n\n1\n<B",
  crlf: "line one\r\n\r\nline two\r\n- item\r\n",
};

const prefixesOf = (text: string) =>
  Array.from({ length: text.length }, (_, index) => text.slice(0, index + 1));

describe("createStreamLexer", () => {
  it.each(Object.entries(FIXTURES))(
    "lexes %s like a whole lex at every appended character",
    (_, text) => {
      const lex = createStreamLexer();

      for (const content of prefixesOf(text)) {
        expect([...lex(content)]).toEqual([...lexAgentMarkdown(content)]);
      }
    },
  );

  it("keeps the blocks it already lexed while the reply grows", () => {
    const lex = createStreamLexer();
    const first = lex("One.\n\nTwo.\n\nThree.\n\nFour");
    const second = lex("One.\n\nTwo.\n\nThree.\n\nFour and more");

    expect(second[0]).toBe(first[0]);
    expect(second.at(-1)).not.toBe(first.at(-1));
  });

  it("lexes again from the start when the content is replaced", () => {
    const lex = createStreamLexer();

    lex("First reply.\n\nStill first.\n\nMore");

    expect([...lex("Another reply")]).toEqual([...lexAgentMarkdown("Another reply")]);
  });
});
