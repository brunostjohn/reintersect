import type { StoredStoryPayload } from "#publicLinks/storyPayload";
import { describe, expect, it } from "@effect/vitest";
import { StoryReadResultSchema } from "@reintersect/story-doc";
import { Array, DateTime, Option, Schema } from "effect";
import { narrowStoredStory } from "#publicLinks/storyNarrow";

const AT = DateTime.unsafeMake(Date.UTC(2026, 9, 20, 9));

const ANCHOR = { type: "hiddenInline", attrs: { id: "a".repeat(22) } };

const HIDDEN_BLOCK = { type: "hiddenBlock", attrs: { id: "b".repeat(22) } };

const AUTHOR = {
  id: "actor-ada",
  name: "Ada",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
} as const;

const RESOURCES: StoredStoryPayload["resources"] = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (blockId: string, ...content: ReadonlyArray<unknown>) => ({
  type: "paragraph",
  attrs: { blockId },
  content,
});

const listItem = (blockId: string, child: unknown) => ({
  type: "listItem",
  attrs: { blockId },
  content: [child],
});

const bulletList = (blockId: string, ...items: ReadonlyArray<unknown>) => ({
  type: "bulletList",
  attrs: { blockId },
  content: items,
});

const prose = (id: string, node: unknown) =>
  ({
    _tag: "prose",
    id,
    region: "body",
    machine: false,
    content: { type: "doc", content: [node] },
  }) as const;

const message = (id: string) => ({
  id,
  author: AUTHOR,
  createdAt: AT,
  content: { type: "doc", content: [paragraph(`${id}-p`, text(id))] },
  fileIds: [],
});

const messageRun = (blockId: string, messageIds: ReadonlyArray<string>) => ({
  type: "messageRun",
  attrs: { blockId, source: { kind: "circle", teamId: "team-1" }, messageIds },
});

const STORED: StoredStoryPayload = {
  masthead: { emoji: null, title: "Launch", phase: "doing", whereStands: null, people: [] },
  blocks: [
    prose("person", paragraph("person", text("Kestrel budget is 40k."))),
    prose("kept", paragraph("kept", text("We ship Friday."))),
    prose(
      "list",
      bulletList(
        "list",
        listItem("item-open", paragraph("item-open-p", text("Open item"))),
        listItem("item-private", paragraph("item-private-p", text("Private item"))),
      ),
    ),
    {
      _tag: "messageRun",
      id: "run",
      region: "body",
      circle: null,
      messages: [message("message-kept"), message("message-purged")],
    },
    {
      _tag: "decisions",
      id: "decisions",
      region: "live",
      items: [],
    },
  ],
  resources: RESOURCES,
  mastheadCites: [],
};

const ungated = (...content: ReadonlyArray<unknown>) =>
  Schema.decodeUnknownSync(StoryReadResultSchema)({
    doc: { type: "doc", content },
    blocks: [],
    coreSeq: 1,
  });

const UNCHANGED = ungated(
  paragraph("person", text("Kestrel budget is 40k.")),
  paragraph("kept", text("We ship Friday.")),
  bulletList(
    "list",
    listItem("item-open", paragraph("item-open-p", text("Open item"))),
    listItem("item-private", paragraph("item-private-p", text("Private item"))),
  ),
  messageRun("run", ["message-kept", "message-purged"]),
  { type: "storyLive", attrs: { blockId: "decisions", kind: "decisions" } },
);

const NARROWED = ungated(
  HIDDEN_BLOCK,
  paragraph("kept", text("We ship Monday.")),
  bulletList(
    "list",
    listItem("item-open", paragraph("item-open-p", text("Open item"))),
    listItem("item-private", paragraph("item-private-p", ANCHOR)),
  ),
  messageRun("run", ["message-kept"]),
  { type: "storyLive", attrs: { blockId: "decisions", kind: "decisions" } },
);

describe("narrowStoredStory", () => {
  it("changes nothing while every frozen block is still in the ungated story", () => {
    expect(narrowStoredStory(STORED, UNCHANGED)).toStrictEqual(Option.none());
  });

  it("removes a paragraph made private, a private list item and a purged run message", () => {
    const narrowed = Option.getOrThrow(narrowStoredStory(STORED, NARROWED));
    const blockOf = (id: string) => Array.findFirst(narrowed.blocks, (block) => block.id === id);

    expect(Array.map(narrowed.blocks, ({ id }) => id)).toStrictEqual([
      "kept",
      "list",
      "run",
      "decisions",
    ]);
    expect(blockOf("kept")).toStrictEqual(Option.some(STORED.blocks[1]));
    expect(blockOf("list")).toMatchObject({
      value: {
        content: {
          content: [
            {
              type: "bulletList",
              content: [{ attrs: { blockId: "item-open" } }],
            },
          ],
        },
      },
    });
    expect(blockOf("run")).toMatchObject({ value: { messages: [{ id: "message-kept" }] } });
    expect(JSON.stringify(narrowed)).not.toContain("Kestrel");
    expect(JSON.stringify(narrowed)).not.toContain("Private item");
    expect(JSON.stringify(narrowed)).not.toContain("message-purged");
  });

  it("drops a block that left the story and keeps the frozen words of one that was edited", () => {
    const narrowed = Option.getOrThrow(
      narrowStoredStory(STORED, ungated(paragraph("kept", text("We ship Monday.")))),
    );

    expect(narrowed.blocks).toStrictEqual([STORED.blocks[1]]);
  });

  it("keeps a table cell that lost its only paragraph as an empty cell", () => {
    const table = (cellContent: unknown) => ({
      type: "table",
      attrs: { blockId: "table" },
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [cellContent] },
            { type: "tableCell", content: [paragraph("cell-open", text("Open"))] },
          ],
        },
      ],
    });
    const stored = {
      ...STORED,
      blocks: [prose("table", table(paragraph("cell-private", text("Secret cell"))))],
    };
    const narrowed = Option.getOrThrow(
      narrowStoredStory(stored, ungated(table(paragraph("cell-private", ANCHOR)))),
    );

    expect(narrowed.blocks).toMatchObject([
      {
        content: {
          content: [
            {
              content: [
                {
                  content: [
                    { type: "tableCell", content: [{ type: "paragraph" }] },
                    { type: "tableCell", content: [{ content: [{ text: "Open" }] }] },
                  ],
                },
              ],
            },
          ],
        },
      },
    ]);
    expect(JSON.stringify(narrowed)).not.toContain("Secret cell");
  });
});
