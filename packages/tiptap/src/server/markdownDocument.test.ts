import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";
import { MarkdownDocumentError } from "#errors/markdownDocument.ts";
import { TiptapTitleSchema, validateTiptapDocument } from "#isomorphic/validators.ts";
import {
  firstLineTitle,
  MAX_MARKDOWN_CHARS,
  markdownToDocument,
  plainTitleDocument,
} from "./markdownDocument";

const toPost = (markdown: string) => markdownToDocument({ markdown, type: "posts" });

const blocks = (document: JSONContent) => document.content ?? [];

const text = (value: string, marks?: JSONContent["marks"]) =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (...content: JSONContent[]) => ({ type: "paragraph", content });

const timedExit = (markdown: string) =>
  Effect.gen(function* () {
    const startedAt = performance.now();
    const exit = yield* Effect.exit(toPost(markdown));

    return { exit, elapsed: performance.now() - startedAt };
  });

const failure = (reason: MarkdownDocumentError["reason"]) =>
  Exit.fail(new MarkdownDocumentError({ reason }));

const PULL_REQUEST_SECTION = [
  "## Move ingest retries onto the shared queue",
  "",
  "This change moves the **ingest pipeline** onto the shared queue so retries survive a deploy. The previous worker kept retry state in memory, which meant a restart dropped every pending event and the [runbook](https://example.com/runbook) asked on-call to replay them by hand. Now the queue owns the retry schedule and the worker only acknowledges an event after the conversation commits, so a crash between the insert and the acknowledgement replays the event instead of losing it.",
  "",
  "Idempotency comes from the `deliveryId` that every sender already includes. The handler records it in the same transaction as the conversation, so a replayed delivery finds the row and returns the original result. Senders that retry on their own schedule, such as GitHub after a timeout, get the same answer twice instead of two conversations, and the *metrics* dashboard now splits first deliveries from replays.",
  "",
  "- Move `ingestEvent` behind the queue and keep the handler idempotent on `deliveryId` so replays return the first result",
  "- Add a bounded jittered retry schedule with five attempts and drop the ~~in-memory timer~~ that used to own retries",
  "- [x] Update the runbook and remove the manual replay section now that the queue replays pending events itself",
  "",
  "```ts",
  "const schedule = Schedule.exponential(Duration.millis(200)).pipe(Schedule.jittered);",
  "```",
  "",
  "> Dashboards that filter on the old queue name need an update before this merges, otherwise the ingest panel reads zero.",
  "",
  "",
].join("\n");

const titleText = (document: JSONContent) => document.content?.[0]?.content?.[0]?.text ?? "";

describe("markdownToDocument", () => {
  it.effect("maps headings and clamps the level to 3", () =>
    Effect.gen(function* () {
      const document = yield* toPost("# One\n\n###### Six");

      expect(blocks(document)).toEqual([
        { type: "heading", attrs: { level: 1 }, content: [text("One")] },
        { type: "heading", attrs: { level: 3 }, content: [text("Six")] },
      ]);
    }),
  );

  it.effect("maps paragraphs and line breaks", () =>
    Effect.gen(function* () {
      const document = yield* toPost("first line\nsecond line");

      expect(blocks(document)).toEqual([
        paragraph(text("first line"), { type: "hardBreak" }, text("second line")),
      ]);
    }),
  );

  it.effect("maps blockquotes with their children", () =>
    Effect.gen(function* () {
      const document = yield* toPost("> quoted **words**");

      expect(blocks(document)).toEqual([
        {
          type: "blockquote",
          content: [paragraph(text("quoted "), text("words", [{ type: "bold" }]))],
        },
      ]);
    }),
  );

  it.effect("maps bullet lists", () =>
    Effect.gen(function* () {
      const document = yield* toPost("- one\n- two");

      expect(blocks(document)).toEqual([
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [paragraph(text("one"))] },
            { type: "listItem", content: [paragraph(text("two"))] },
          ],
        },
      ]);
    }),
  );

  it.effect("keeps the ordered list start when it isn't 1", () =>
    Effect.gen(function* () {
      const document = yield* toPost("3. three\n4. four");

      expect(blocks(document)[0]).toMatchObject({ type: "orderedList", attrs: { start: 3 } });
      expect(blocks(document)[0]?.content).toHaveLength(2);
    }),
  );

  it.effect("nests a bullet list inside an ordered list", () =>
    Effect.gen(function* () {
      const document = yield* toPost("1. outer\n   - inner");

      expect(blocks(document)).toEqual([
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [
                paragraph(text("outer")),
                {
                  type: "bulletList",
                  content: [{ type: "listItem", content: [paragraph(text("inner"))] }],
                },
              ],
            },
          ],
        },
      ]);
    }),
  );

  it.effect("wraps loose list items and task markers in paragraphs", () =>
    Effect.gen(function* () {
      const document = yield* toPost("- [x] done\n\n- [ ] todo");
      const items = blocks(document)[0]?.content ?? [];

      expect(items.map((item) => item.content?.[0])).toEqual([
        paragraph(text("[x] "), text("done")),
        paragraph(text("[ ] "), text("todo")),
      ]);
    }),
  );

  it.effect("maps fenced code to a codeBlock with its language", () =>
    Effect.gen(function* () {
      const document = yield* toPost("```ts\nconst a = 1;\n```\n\n```\nplain\n```");

      expect(blocks(document)).toEqual([
        { type: "codeBlock", attrs: { language: "ts" }, content: [text("const a = 1;")] },
        { type: "codeBlock", attrs: { language: null }, content: [text("plain")] },
      ]);
    }),
  );

  it.effect("maps horizontal rules", () =>
    Effect.gen(function* () {
      const document = yield* toPost("above\n\n---\n\nbelow");

      expect(blocks(document)[1]).toEqual({ type: "horizontalRule" });
    }),
  );

  it.effect("maps inline marks", () =>
    Effect.gen(function* () {
      const document = yield* toPost("**b** *i* ~~s~~ `c` \\*x");

      expect(blocks(document)).toEqual([
        paragraph(
          text("b", [{ type: "bold" }]),
          text(" "),
          text("i", [{ type: "italic" }]),
          text(" "),
          text("s", [{ type: "strike" }]),
          text(" "),
          text("c", [{ type: "code" }]),
          text(" "),
          text("*"),
          text("x"),
        ),
      ]);
    }),
  );

  it.effect("keeps safe links and drops the mark from unsafe ones", () =>
    Effect.gen(function* () {
      const document = yield* toPost(
        "[site](https://example.com) [mail](mailto:a@example.com) [bad](javascript:alert(1))",
      );

      expect(blocks(document)).toEqual([
        paragraph(
          text("site", [{ type: "link", attrs: { href: "https://example.com" } }]),
          text(" "),
          text("mail", [{ type: "link", attrs: { href: "mailto:a@example.com" } }]),
          text(" "),
          text("bad"),
        ),
      ]);
    }),
  );

  it.effect("turns an image into link text", () =>
    Effect.gen(function* () {
      const document = yield* toPost(
        "![diagram](https://example.com/d.png) ![](https://x.io/a.png)",
      );

      expect(blocks(document)).toEqual([
        paragraph(
          text("diagram", [{ type: "link", attrs: { href: "https://example.com/d.png" } }]),
          text(" "),
          text("https://x.io/a.png", [{ type: "link", attrs: { href: "https://x.io/a.png" } }]),
        ),
      ]);
    }),
  );

  it.effect("turns a GFM table into a table with a header row, alignment and inline marks", () =>
    Effect.gen(function* () {
      const document = yield* toPost(
        "| Metric | Value |\n| --- | ---: |\n| **Revenue** | 10<br>net |\n| Churn |  |",
      );
      const cell = (type: string, content: JSONContent[], align: string | null = null) => ({
        type,
        attrs: { colspan: 1, rowspan: 1, colwidth: null, align },
        content: [paragraph(...content)],
      });

      expect(blocks(document)).toEqual([
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("tableHeader", [text("Metric")]),
                cell("tableHeader", [text("Value")], "right"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("tableCell", [text("Revenue", [{ type: "bold" }])]),
                cell("tableCell", [text("10"), { type: "hardBreak" }, text("net")], "right"),
              ],
            },
            {
              type: "tableRow",
              content: [cell("tableCell", [text("Churn")]), cell("tableCell", [], "right")],
            },
          ],
        },
      ]);
    }),
  );

  it.effect("keeps a table over the column limit as a codeBlock", () =>
    Effect.gen(function* () {
      const columns = Array.from({ length: 21 }, (_, index) => `c${index}`);
      const table = [
        `| ${columns.join(" | ")} |`,
        `| ${columns.map(() => "---").join(" | ")} |`,
        `| ${columns.map(() => "1").join(" | ")} |`,
      ].join("\n");
      const document = yield* toPost(table);

      expect(blocks(document)).toEqual([
        { type: "codeBlock", attrs: { language: null }, content: [text(table)] },
      ]);
    }),
  );

  it.effect("turns HTML into plain text", () =>
    Effect.gen(function* () {
      const document = yield* toPost(
        "<div>hi <b>there</b> &amp; you<script>alert(1)</script></div>\n\ninline <span>tag</span>",
      );

      expect(blocks(document)).toEqual([
        paragraph(text("hi there & you")),
        paragraph(text("inline "), text("tag")),
      ]);
    }),
  );

  it.effect(
    'rejects "*a " x 6500 (19.5k chars, 2.3 s unguarded under Bun) as too-complex within 100 ms',
    () =>
      Effect.gen(function* () {
        const { exit, elapsed } = yield* timedExit("*a ".repeat(6500));

        expect(exit).toStrictEqual(failure("too-complex"));
        expect(elapsed).toBeLessThan(100);
      }),
  );

  it.effect(
    'rejects ">" x 39000 (stack overflow after 2.8 s unguarded under Bun) as too-complex within 100 ms',
    () =>
      Effect.gen(function* () {
        const { exit, elapsed } = yield* timedExit(">".repeat(39_000));

        expect(exit).toStrictEqual(failure("too-complex"));
        expect(elapsed).toBeLessThan(100);
      }),
  );

  it.effect(
    'rejects "- > " x 9000 (stack overflow after 3.1 s unguarded under Bun) as too-complex within 100 ms',
    () =>
      Effect.gen(function* () {
        const { exit, elapsed } = yield* timedExit("- > ".repeat(9000));

        expect(exit).toStrictEqual(failure("too-complex"));
        expect(elapsed).toBeLessThan(100);
      }),
  );

  it.effect("rejects markdown longer than MAX_MARKDOWN_CHARS as too-long", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(toPost("a".repeat(MAX_MARKDOWN_CHARS + 1)));

      expect(exit).toStrictEqual(failure("too-long"));
    }),
  );

  it.effect("converts a 40k-char pull request body (48-67 ms under Bun) within 250 ms", () =>
    Effect.gen(function* () {
      const markdown = PULL_REQUEST_SECTION.repeat(
        Math.floor(MAX_MARKDOWN_CHARS / PULL_REQUEST_SECTION.length),
      );
      const startedAt = performance.now();
      const document = yield* toPost(markdown);

      expect(performance.now() - startedAt).toBeLessThan(250);
      expect(markdown.length).toBeGreaterThan(38_000);
      expect(yield* validateTiptapDocument({ type: "posts", document })).toEqual(document);
    }),
  );

  it.effect("fails with empty for blank markdown", () =>
    Effect.gen(function* () {
      const results = yield* Effect.all([toPost(""), toPost("  \n\t\n"), toPost("<!-- x -->")], {
        mode: "either",
      });

      expect(results.map((result) => result._tag)).toEqual(["Left", "Left", "Left"]);

      const exit = yield* Effect.exit(toPost(" "));

      expect(exit).toStrictEqual(Exit.fail(new MarkdownDocumentError({ reason: "empty" })));
    }),
  );

  it.effect("produces content valid for both posts and comments", () =>
    Effect.gen(function* () {
      const markdown =
        "# Title\n\n> quote\n\n1. a\n   - b\n\n```js\nx\n```\n\n---\n\n[**`l`**](http://x.io) ***x***\n\n| a | b |\n| :-- | --- |\n| 1 | 2<br/>3 |";

      for (const type of ["posts", "comments"] as const) {
        const document = yield* markdownToDocument({ markdown, type });

        expect(yield* validateTiptapDocument({ type, document })).toEqual(document);
      }
    }),
  );
});

describe("plainTitleDocument", () => {
  it("keeps short titles as they are", () => {
    const document = plainTitleDocument("  Deploy   finished  ");

    expect(titleText(document)).toBe("Deploy finished");
    expect(Schema.is(TiptapTitleSchema)(document)).toBe(true);
  });

  it("cuts long titles on a word boundary with an ellipsis", () => {
    const document = plainTitleDocument(`${"word ".repeat(40)}end`);
    const title = titleText(document);

    expect(title.length).toBeLessThanOrEqual(120);
    expect(title.endsWith("word…")).toBe(true);
    expect(Schema.is(TiptapTitleSchema)(document)).toBe(true);
  });

  it("cuts a title without spaces at the limit", () => {
    const title = titleText(plainTitleDocument("x".repeat(200)));

    expect(title).toBe(`${"x".repeat(119)}…`);
  });
});

describe("firstLineTitle", () => {
  it("returns the first non-empty line without markdown markers", () => {
    expect(firstLineTitle("\n\n## **Build** failed on `main`\nmore")).toBe("Build failed on main");
    expect(firstLineTitle("> - quoted item")).toBe("quoted item");
    expect(firstLineTitle("1. [first](https://x.io) step")).toBe("first step");
    expect(firstLineTitle("* starred")).toBe("starred");
    expect(firstLineTitle("  \n#\nreal")).toBe("real");
  });
});
