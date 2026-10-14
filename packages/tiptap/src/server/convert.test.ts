import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { quoteNode } from "#isomorphic/quote/index.ts";
import { assetMarker, convertToMarkdown, convertToPlainText } from "./convert";

const contentWithMentions: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Hey " },
        {
          type: "mention",
          attrs: { id: "member-1", text: "Austin Powers", itemType: "person" },
        },
        { type: "text", text: ", review " },
        {
          type: "mention",
          attrs: { id: "post-1", text: "Launch Plan", itemType: "post" },
        },
      ],
    },
  ],
};

const contentWithCustomEmoji: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "hello " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } },
        { type: "text", text: " world" },
      ],
    },
  ],
};

const contentWithUnderscoredCustomEmoji: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "ship " },
        { type: "customEmoji", attrs: { id: "emoji-2", name: "party_parrot" } },
        { type: "text", text: " snake_case_word" },
      ],
    },
  ],
};

const structuredContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Rollout" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", marks: [{ type: "bold" }], text: "Ada" },
        { type: "text", text: " owns the rollout." },
      ],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Alerts page the on-call." }],
    },
  ],
};

const decisionContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "We alert on replica lag." }],
    },
    {
      type: "details",
      attrs: { open: false },
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "Context" }] },
        {
          type: "detailsContent",
          content: [
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", marks: [{ type: "bold" }], text: "Rejected" },
                        { type: "text", text: " rely on customer reports." },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const fileNode: JSONContent = {
  type: "file",
  attrs: { id: "asset-file-1", title: "Q3 plan.pdf", type: "application/pdf", size: 2_202_010 },
};

const imageNode: JSONContent = {
  type: "image",
  attrs: { id: "asset-image-1", src: "https://cdn.test/a.png", title: null, alt: "Dashboard" },
};

const inlineAttachmentContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "See " },
        fileNode,
        { type: "text", text: " and " },
        imageNode,
      ],
    },
  ],
};

const blockAttachmentContent: JSONContent = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Attached below." }] },
    fileNode,
    imageNode,
    { type: "paragraph", content: [{ type: "text", text: "Thanks." }] },
  ],
};

const nullAttributeContent: JSONContent = {
  type: "doc",
  content: [
    { type: "file", attrs: { id: null, title: null, type: null, size: null } },
    { type: "image", attrs: { id: null, src: null, title: null, alt: null } },
  ],
};

const FILE_MARKER = '[file "Q3 plan.pdf" (application/pdf, 2.1 MB) asset:asset-file-1]';
const IMAGE_MARKER = '[image "Dashboard" asset:asset-image-1]';

describe("convertToMarkdown", () => {
  it.effect("renders mentions as plain @-text", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("comments", contentWithMentions)).toBe(
        "Hey @Austin Powers, review @Launch Plan",
      );
    }),
  );

  it.effect("renders custom emoji as shortcodes", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("comments", contentWithCustomEmoji)).toBe(
        "hello :party: world",
      );
    }),
  );

  it.effect.each(["comments", "posts", "title"] as const)(
    "keeps underscores in a custom emoji shortcode verbatim for %s",
    (type) =>
      Effect.gen(function* () {
        expect(yield* convertToMarkdown(type, contentWithUnderscoredCustomEmoji)).toBe(
          "ship :party_parrot: snake\\_case\\_word",
        );
      }),
  );

  it.effect("keeps document structure as markdown", () =>
    Effect.gen(function* () {
      const markdown = yield* convertToMarkdown("posts", structuredContent);

      expect(markdown).toContain("## Rollout");
      expect(markdown).toContain("**Ada** owns the rollout.");
    }),
  );
});

describe("convertToPlainText", () => {
  it.effect("renders mentions as plain @-text", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", contentWithMentions)).toBe(
        "Hey @Austin Powers, review @Launch Plan",
      );
    }),
  );

  it.effect("renders custom emoji as shortcodes", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", contentWithCustomEmoji)).toBe(
        "hello :party: world",
      );
      expect(yield* convertToPlainText("agentPrompt", contentWithCustomEmoji)).toBe(
        "hello :party: world",
      );
    }),
  );

  it.effect("separates blocks with a single blank line", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("posts", structuredContent)).toBe(
        "Rollout\n\nAda owns the rollout.\n\nAlerts page the on-call.",
      );
    }),
  );

  it.effect("collapses the separator runs produced by nested wrapper blocks", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("decisions", decisionContent)).toBe(
        "We alert on replica lag.\n\nContext\n\nRejected rely on customer reports.",
      );
    }),
  );
});

describe("convertToPlainText asset markers", () => {
  it.effect("keeps the default output free of markers", () =>
    Effect.gen(function* () {
      const expected = "Attached below.\n\nQ3 plan.pdf\n\nThanks.";

      expect(yield* convertToPlainText("posts", blockAttachmentContent)).toBe(expected);
      expect(
        yield* convertToPlainText("posts", blockAttachmentContent, { assetMarkers: false }),
      ).toBe(expected);
    }),
  );

  it.effect("marks attachments nested in a paragraph", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText("comments", inlineAttachmentContent, { assetMarkers: true }),
      ).toBe(`See \n\n${FILE_MARKER} and \n\n${IMAGE_MARKER}`);
    }),
  );

  it.effect("marks top-level attachment blocks once each", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText("posts", blockAttachmentContent, { assetMarkers: true }),
      ).toBe(`Attached below.\n\n${FILE_MARKER}\n\n${IMAGE_MARKER}\n\nThanks.`);
    }),
  );

  it.effect("falls back for null attributes and omits a missing asset id", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("posts", nullAttributeContent, { assetMarkers: true })).toBe(
        '[file "File" (unknown)]\n\n[image "image"]',
      );
    }),
  );

  it.effect("replaces double quotes in titles so the marker stays parseable", () =>
    Effect.gen(function* () {
      const content: JSONContent = {
        type: "doc",
        content: [
          {
            type: "file",
            attrs: {
              id: "file-9",
              title: 'The "final" plan.pdf',
              type: "application/pdf",
              size: 1536,
            },
          },
          { type: "image", attrs: { id: "img-9", title: 'Say "cheese"' } },
        ],
      };

      expect(yield* convertToPlainText("posts", content, { assetMarkers: true })).toBe(
        "[file \"The 'final' plan.pdf\" (application/pdf, 1.5 KB) asset:file-9]\n\n[image \"Say 'cheese'\" asset:img-9]",
      );
    }),
  );

  it.effect("prefers the image title over its alt text", () =>
    Effect.gen(function* () {
      const content: JSONContent = {
        type: "doc",
        content: [{ type: "image", attrs: { id: "img-2", title: "Chart", alt: "Alt" } }],
      };

      expect(yield* convertToPlainText("posts", content, { assetMarkers: true })).toBe(
        '[image "Chart" asset:img-2]',
      );
    }),
  );

  it.effect("leaves markdown conversion untouched", () =>
    Effect.gen(function* () {
      const markdown = yield* convertToMarkdown("posts", blockAttachmentContent);

      expect(markdown).not.toContain("asset:");
      expect(markdown).toContain("Attached below.");
    }),
  );
});

const videoAttrs = {
  id: "vid-1",
  title: "Launch demo",
  size: 1234,
  type: "video/mp4",
  durationMs: 83_400,
};

const videoDoc = (attrs: Record<string, unknown>): JSONContent => ({
  type: "doc",
  content: [{ type: "video", attrs }],
});

const momentDoc = (attrs: Record<string, unknown>): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "See " },
        { type: "videoMoment", attrs },
        { type: "text", text: " now" },
      ],
    },
  ],
});

describe("convertToPlainText video markers", () => {
  it.effect("marks a video with its title, duration and asset id", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("posts", videoDoc(videoAttrs), { assetMarkers: true })).toBe(
        '[video "Launch demo" (1:23) asset:vid-1]',
      );
    }),
  );

  it.effect("omits the duration when it is unknown", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText("posts", videoDoc({ ...videoAttrs, durationMs: null }), {
          assetMarkers: true,
        }),
      ).toBe('[video "Launch demo" asset:vid-1]');
    }),
  );

  it.effect("replaces double quotes in the title and formats hours", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText(
          "posts",
          videoDoc({ ...videoAttrs, title: 'Say "hi"', durationMs: 3_723_000 }),
          { assetMarkers: true },
        ),
      ).toBe("[video \"Say 'hi'\" (1:02:03) asset:vid-1]");
    }),
  );

  it.effect("falls back to Video without a title", () =>
    Effect.gen(function* () {
      const { title: _title, ...untitled } = videoAttrs;

      expect(yield* convertToPlainText("posts", videoDoc(untitled), { assetMarkers: true })).toBe(
        '[video "Video" (1:23) asset:vid-1]',
      );
    }),
  );

  it.effect("writes the same video marker from the standalone helper", () =>
    Effect.gen(function* () {
      const marker = assetMarker({
        durationMs: videoAttrs.durationMs,
        id: videoAttrs.id,
        kind: "video",
        title: videoAttrs.title,
      });

      expect(marker).toBe('[video "Launch demo" (1:23) asset:vid-1]');
      expect(yield* convertToPlainText("posts", videoDoc(videoAttrs), { assetMarkers: true })).toBe(
        marker,
      );
      expect(assetMarker({ durationMs: null, id: "vid-2", kind: "video", title: "" })).toBe(
        '[video "Video" asset:vid-2]',
      );
    }),
  );

  it.effect("marks a moment inline with its label", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText(
          "posts",
          momentDoc({ assetId: "vid-1", timeMs: 83_000, label: "pricing" }),
          { assetMarkers: true },
        ),
      ).toBe('See [moment 1:23 "pricing" asset:vid-1] now');
    }),
  );

  it.effect("omits an empty moment label", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText("posts", momentDoc({ assetId: "vid-1", timeMs: 83_000 }), {
          assetMarkers: true,
        }),
      ).toBe("See [moment 1:23 asset:vid-1] now");
    }),
  );

  it.effect("converts video nodes without markers and to markdown", () =>
    Effect.gen(function* () {
      const content: JSONContent = {
        type: "doc",
        content: [
          ...(videoDoc(videoAttrs).content ?? []),
          ...(momentDoc({ assetId: "vid-1", timeMs: 83_000, label: "pricing" }).content ?? []),
        ],
      };

      const expected = "▶ Launch demo (1:23)\n\nSee ▶ 1:23 pricing now";

      expect(yield* convertToPlainText("posts", content)).toBe(expected);
      expect(yield* convertToMarkdown("posts", content)).toBe(expected);
    }),
  );
});

describe("assetMarker", () => {
  it.effect("writes the same file marker the serializer writes", () =>
    Effect.gen(function* () {
      const marker = assetMarker({
        id: fileNode.attrs?.id,
        kind: "file",
        size: fileNode.attrs?.size,
        title: fileNode.attrs?.title,
        type: fileNode.attrs?.type,
      });

      expect(marker).toBe(FILE_MARKER);
      expect(
        yield* convertToPlainText(
          "posts",
          { type: "doc", content: [fileNode] },
          {
            assetMarkers: true,
          },
        ),
      ).toBe(marker);
    }),
  );

  it.effect("writes the same image marker the serializer writes", () =>
    Effect.gen(function* () {
      const marker = assetMarker({
        id: imageNode.attrs?.id,
        kind: "image",
        title: imageNode.attrs?.title ?? imageNode.attrs?.alt,
      });

      expect(marker).toBe(IMAGE_MARKER);
      expect(
        yield* convertToPlainText(
          "posts",
          { type: "doc", content: [imageNode] },
          {
            assetMarkers: true,
          },
        ),
      ).toBe(marker);
    }),
  );

  it.effect("falls back for missing attributes the way the serializer does", () =>
    Effect.gen(function* () {
      const markers = [
        assetMarker({ id: null, kind: "file", size: null, title: null, type: null }),
        assetMarker({ id: null, kind: "image", title: null }),
      ].join("\n\n");

      expect(yield* convertToPlainText("posts", nullAttributeContent, { assetMarkers: true })).toBe(
        markers,
      );
    }),
  );
});

const quotedReplyContent: JSONContent = {
  type: "doc",
  content: [
    quoteNode({
      source: { kind: "post", id: "post-1" },
      anchor: { exact: "Ship Friday", prefix: "", suffix: "", start: 0 },
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Ship Friday" }] },
        { type: "paragraph", content: [{ type: "text", text: "after review" }] },
      ],
    }),
    { type: "paragraph", content: [{ type: "text", text: "Works for me." }] },
  ],
};

describe("quotes", () => {
  it.effect("renders the quote caption in post markdown", () =>
    Effect.gen(function* () {
      const markdown = yield* convertToMarkdown("posts", quotedReplyContent);

      expect(markdown.startsWith("> Quoting a post:\n> \n> Ship Friday")).toBe(true);
      expect(markdown).not.toContain("Quoted");
    }),
  );

  it.effect("renders quoted lines in plain text", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", quotedReplyContent)).toBe(
        "> Quoting a post:\n> Ship Friday\n> after review\n\nWorks for me.",
      );
    }),
  );

  it.effect("captions a quoted video moment with its time in plain text", () =>
    Effect.gen(function* () {
      const content: JSONContent = {
        type: "doc",
        content: [
          quoteNode({
            source: { kind: "video", id: "upload-1", timeMs: 83_000, label: "Demo" },
            anchor: { exact: "Ship Friday", prefix: "", suffix: "", start: 0 },
            content: [{ type: "paragraph", content: [{ type: "text", text: "Ship Friday" }] }],
          }),
        ],
      };

      expect(yield* convertToPlainText("comments", content)).toBe(
        "> Quoting the video at 1:23:\n> Ship Friday",
      );
    }),
  );

  it.effect("reads a 1:1 call quote held in a direct message", () =>
    Effect.gen(function* () {
      const content: JSONContent = {
        type: "doc",
        content: [
          quoteNode({
            source: {
              kind: "call",
              id: "call-1",
              postId: null,
              fromSeq: 4,
              toSeq: 4,
              startMs: 83_000,
              spokenAt: null,
            },
            anchor: { exact: "Ship Friday", prefix: "", suffix: "", start: 0 },
            content: [{ type: "paragraph", content: [{ type: "text", text: "Ship Friday" }] }],
          }),
        ],
      };

      expect(yield* convertToPlainText("messages", content)).toBe(
        "> Quoting the call at 1:23:\n> Ship Friday",
      );
    }),
  );

  it.effect("renders quoted lines in markdown", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("comments", quotedReplyContent)).toBe(
        "> Quoting a post:\n> \n> Ship Friday\n> \n> after review\n\nWorks for me.",
      );
    }),
  );
});

type TableCellType = "tableHeader" | "tableCell";

const tableCellOf =
  (type: TableCellType) =>
  (paragraphs: ReadonlyArray<string>, attrs: Record<string, unknown> = {}): JSONContent => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
    content: paragraphs.map((text) =>
      text === ""
        ? { type: "paragraph" }
        : { type: "paragraph", content: [{ type: "text", text }] },
    ),
  });

const th = tableCellOf("tableHeader");
const td = tableCellOf("tableCell");

const tableDoc = (...rows: ReadonlyArray<JSONContent>[]): JSONContent => ({
  type: "doc",
  content: [
    { type: "table", content: rows.map((cells) => ({ type: "tableRow", content: [...cells] })) },
  ],
});

const twoByTwoTable = tableDoc(
  [th(["Owner"]), th(["Status"])],
  [td(["Ada"]), td(["Shipped", "Needs docs"])],
);

describe("tables", () => {
  it.effect("joins the paragraphs of a cell with <br> in a GFM table", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("posts", twoByTwoTable)).toBe(
        "| Owner | Status |\n| --- | --- |\n| Ada | Shipped<br>Needs docs |",
      );
    }),
  );

  it.effect("renders the table node's text as rows of cells joined by a pipe", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", twoByTwoTable)).toBe(
        "Owner | Status\nAda | Shipped Needs docs",
      );
    }),
  );

  it.effect("keeps empty and merged cells in their columns and escapes every pipe", () =>
    Effect.gen(function* () {
      const content = tableDoc(
        [th([""]), th(["Q1", "Q2"], { colspan: 2, align: "right" })],
        [td(["Revenue"], { rowspan: 2 }), td([""]), td(["a | b | c"])],
        [td(["10"]), td(["20"])],
      );

      expect(yield* convertToMarkdown("posts", content)).toBe(
        [
          "|  | Q1<br>Q2 |  |",
          "| --- | ---: | --- |",
          "| Revenue |  | a \\| b \\| c |",
          "|  | 10 | 20 |",
        ].join("\n"),
      );
    }),
  );

  it.effect("keeps inline formatting, hard breaks and custom emoji inside cells", () =>
    Effect.gen(function* () {
      const cell: JSONContent = {
        type: "tableCell",
        attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", marks: [{ type: "bold" }], text: "Ship" },
              { type: "hardBreak" },
              { type: "customEmoji", attrs: { id: "emoji-2", name: "party_parrot" } },
            ],
          },
        ],
      };
      const content = tableDoc([th(["Plan"])], [cell]);

      expect(yield* convertToMarkdown("comments", content)).toBe(
        "| Plan |\n| --- |\n| **Ship**<br>:party_parrot: |",
      );
    }),
  );

  it.effect("separates a table from the surrounding blocks", () =>
    Effect.gen(function* () {
      const content: JSONContent = {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Before" }] },
          ...(twoByTwoTable.content ?? []),
          { type: "paragraph", content: [{ type: "text", text: "After" }] },
        ],
      };

      expect(yield* convertToMarkdown("posts", content)).toBe(
        "Before\n\n| Owner | Status |\n| --- | --- |\n| Ada | Shipped<br>Needs docs |\n\nAfter",
      );
    }),
  );
});
