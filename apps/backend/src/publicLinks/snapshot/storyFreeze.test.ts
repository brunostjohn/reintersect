import type { StoryCleanFacts } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { StoryReadResultSchema } from "@reintersect/story-doc";
import { Array, HashMap, Option, Schema } from "effect";
import { cleanStoryProse } from "./storyBlocks";
import { cleanNode, storyQuoteSources } from "./storyClean";
import { storyOrigins, storyUnits } from "./storyFreeze";
import { FrozenStoryUnit } from "./types";

const CANARY = "KESTREL-7";

const PRIVATE_GATE = "circle:team-private";

const FALLBACK_TITLE = { emoji: null, text: "Fallback" };

const text = (value: string, marks?: ReadonlyArray<unknown>) =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (blockId: string | null, ...content: ReadonlyArray<unknown>) => ({
  type: "paragraph",
  ...(blockId === null ? {} : { attrs: { blockId } }),
  content,
});

const citation = (ref: string) => ({
  type: "provenance",
  attrs: { sources: [{ kind: "chat_message", ref, quote: "Thursday works" }] },
});

const WRITER = {
  owner: "writer",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: "w",
};

const PERSON = { owner: "person", humanAuthored: true, lastHumanEditAt: 1, lastAgentWriteId: null };

interface BlockOptions {
  readonly blockId: string;
  readonly region: string;
  readonly origin: unknown;
}

const block = ({ blockId, region, origin }: BlockOptions) => ({
  blockId,
  hash: `hash-${blockId}`,
  gate: null,
  origin,
  region,
});

const readOf = (content: ReadonlyArray<unknown>, blocks: ReadonlyArray<unknown> = []) =>
  Schema.decodeUnknownSync(StoryReadResultSchema)({
    doc: { type: "doc", content },
    blocks,
    coreSeq: 3,
  });

const NO_FACTS: StoryCleanFacts = { quotes: HashMap.empty(), videoOwners: HashMap.empty() };

const FACTS: StoryCleanFacts = {
  quotes: HashMap.make([
    "reply:reply-1",
    {
      author: { name: "Ada", avatarUrl: null },
      place: { name: "Product", emoji: "🚀" },
      at: "2026-10-20T09:00:00.000Z",
    },
  ]),
  videoOwners: HashMap.make(["video-1", "chatMessage:message-9"]),
};

const STORY_DOC = [
  { type: "storyTitle", attrs: { emoji: "📱" }, content: [text("Mobile app")] },
  { type: "storyRegion", attrs: { blockId: "region-now", kind: "now" } },
  paragraph(
    "now-1",
    text("The beta ships on Thursday.", [citation("message-cited")]),
    text(` ${CANARY} inline`, [{ type: "gate", attrs: { gate: PRIVATE_GATE } }]),
    { type: "hiddenInline", attrs: { id: "a".repeat(22) } },
  ),
  {
    type: "privateSection",
    attrs: { blockId: "private-1", gate: PRIVATE_GATE },
    content: [paragraph("private-2", text(`${CANARY} section`))],
  },
  { type: "hiddenBlock", attrs: { id: "b".repeat(22) } },
  {
    type: "agentPrompt",
    attrs: { blockId: "prompt-1", runId: null, askedByMemberId: null, state: "draft" },
    content: [text(`${CANARY} prompt`)],
  },
  { type: "storyLive", attrs: { blockId: "live-conversations", kind: "conversations" } },
  { type: "storyLive", attrs: { blockId: "live-people", kind: "people" } },
  {
    type: "messageRun",
    attrs: {
      blockId: "run-circle",
      source: { kind: "circle", teamId: "team-1" },
      messageIds: ["message-1", "message-2"],
    },
  },
  {
    type: "messageRun",
    attrs: {
      blockId: "run-agent",
      source: { kind: "agentChat", conversationId: "chat-1" },
      messageIds: ["event-1"],
    },
  },
  {
    type: "messageRun",
    attrs: {
      blockId: "run-dm",
      source: { kind: "dm", memberIds: ["member-a", "member-b"] },
      messageIds: ["dm-1"],
    },
  },
  { type: "storyRegion", attrs: { blockId: "region-history", kind: "history" } },
  paragraph("history-1", text("Started in June.", [citation("message-history")])),
];

const STORY_BLOCKS = [
  block({ blockId: "now-1", region: "now", origin: WRITER }),
  block({ blockId: "live-conversations", region: "live", origin: null }),
  block({ blockId: "run-circle", region: "body", origin: WRITER }),
  block({ blockId: "run-agent", region: "body", origin: WRITER }),
  block({ blockId: "history-1", region: "history", origin: PERSON }),
];

const READ = readOf(STORY_DOC, STORY_BLOCKS);

const nodeOf = (node: unknown) => Option.getOrThrow(Array.head(readOf([node]).doc.content ?? []));

const cleaned = (node: unknown, facts: StoryCleanFacts = NO_FACTS) =>
  Option.getOrThrow(
    Array.head(
      cleanNode(nodeOf(node), { machine: true, deletable: false, origins: HashMap.empty(), facts })
        .nodes,
    ),
  );

describe("storyUnits", () => {
  it("moves the title into the masthead and keeps circle and agent chat runs, never DM runs", () => {
    const { title, units } = storyUnits({ read: READ, fallbackTitle: FALLBACK_TITLE });

    expect(title).toStrictEqual({ emoji: "📱", text: "Mobile app" });
    expect(Array.map(units, ({ _tag, blockId }) => [_tag, blockId])).toStrictEqual([
      ["Prose", "now-1"],
      ["Live", "live-conversations"],
      ["Run", "run-circle"],
      ["AgentRun", "run-agent"],
      ["Prose", "history-1"],
    ]);
    expect(units[3]).toStrictEqual(
      FrozenStoryUnit.AgentRun({
        blockId: "run-agent",
        region: "body",
        conversationId: "chat-1",
        messageIds: ["event-1"],
      }),
    );
  });
});

describe("cleanStoryProse", () => {
  const prose = cleanStoryProse({
    units: storyUnits({ read: READ, fallbackTitle: FALLBACK_TITLE }).units,
    context: { machine: false, deletable: false, origins: storyOrigins(READ), facts: NO_FACTS },
  });

  it("never carries gated text, hidden anchors, prompts or private sections", () => {
    const serialized = JSON.stringify([...HashMap.values(prose)]);

    expect(serialized).not.toContain(CANARY);
    expect(serialized).not.toContain("hiddenInline");
    expect(serialized).not.toContain("provenance");
    expect(serialized).not.toContain('"gate"');
  });

  it("turns citations into cite marks that remember who wrote the sentence", () => {
    expect(Option.getOrThrow(HashMap.get(prose, "now-1")).node).toMatchObject({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "The beta ships on Thursday.",
          marks: [
            { type: "storyCite", attrs: { keys: ["chatMessage:message-cited"], machine: true } },
          ],
        },
      ],
    });
    expect(Option.getOrThrow(HashMap.get(prose, "history-1")).node).toMatchObject({
      content: [{ marks: [{ type: "storyCite", attrs: { machine: false } }] }],
    });
  });
});

describe("cleanNode", () => {
  it("freezes a message quote with who wrote it, keyed for the read-time check", () => {
    const quote = {
      type: "quote",
      attrs: {
        source: { kind: "reply", id: "reply-1" },
        anchor: { exact: "Thursday works", prefix: "", suffix: "" },
      },
      content: [paragraph(null, text("Thursday works"))],
    };

    expect(cleaned(quote, FACTS)).toStrictEqual({
      type: "storyQuote",
      attrs: {
        kind: "message",
        author: { name: "Ada", avatarUrl: null },
        place: { name: "Product", emoji: "🚀" },
        at: "2026-10-20T09:00:00.000Z",
        keys: ["chatMessage:reply-1"],
      },
      content: [{ type: "paragraph", content: [{ type: "text", text: "Thursday works" }] }],
    });
    expect(storyQuoteSources([nodeOf(quote)])).toStrictEqual([{ kind: "reply", id: "reply-1" }]);
  });

  it("freezes a call quote as the line and who said it, with no clip, link or time anywhere", () => {
    const call = cleaned({
      type: "quote",
      attrs: {
        source: {
          kind: "call",
          id: "call-1",
          postId: "post-1",
          fromSeq: 3,
          toSeq: 3,
          startMs: 61_000,
          spokenAt: null,
        },
        anchor: { exact: "Ship it on Thursday", prefix: "", suffix: "" },
      },
      content: [paragraph(null, text("Ada", [{ type: "bold" }]), text(": Ship it on Thursday"))],
    });
    const video = cleaned(
      {
        type: "quote",
        attrs: {
          source: { kind: "video", id: "video-1", timeMs: 4000, label: "0:04" },
          anchor: { exact: "Look at this", prefix: "", suffix: "" },
        },
        content: [paragraph(null, text("Look at this"))],
      },
      FACTS,
    );

    expect(call).toMatchObject({
      type: "storyQuote",
      attrs: { kind: "call", author: null, keys: ["call:call-1"] },
      content: [{ content: [{ text: "Ada" }, { text: ": Ship it on Thursday" }] }],
    });
    expect(video).toMatchObject({
      type: "storyQuote",
      attrs: { kind: "video", keys: ["file:video-1", "chatMessage:message-9"] },
    });

    for (const serialized of [JSON.stringify(call), JSON.stringify(video)]) {
      for (const leak of ["startMs", "fromSeq", "postId", "timeMs", "0:04", "http", "playback"]) {
        expect(serialized).not.toContain(leak);
      }
    }
  });

  it("keeps images, files and videos for the file resources and drops video moments", () => {
    const result = cleanNode(
      readOf([
        { type: "image", attrs: { id: "file-1" } },
        { type: "image", attrs: { src: "https://example.com/cat.gif" } },
        { type: "videoMoment", attrs: { assetId: "file-2", timeMs: 1 } },
      ]).doc,
      { machine: false, deletable: false, origins: HashMap.empty(), facts: NO_FACTS },
    );

    expect(result.fileIds).toStrictEqual(["file-1"]);
    expect(JSON.stringify(result.nodes)).not.toContain("videoMoment");
    expect(JSON.stringify(result.nodes)).toContain("cat.gif");
  });

  it("keeps table cells whose only content was gated and drops chart sources and post titles", () => {
    const gated = text(CANARY, [{ type: "gate", attrs: { gate: PRIVATE_GATE } }]);
    const table = cleaned({
      type: "table",
      attrs: { blockId: "table-1" },
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [paragraph(null, gated)] },
            { type: "tableCell", content: [paragraph(null, text("Open"))] },
          ],
        },
      ],
    });
    const chart = cleaned({
      type: "storyChart",
      attrs: {
        blockId: "chart-1",
        chart: { kind: "bar" },
        sources: [{ kind: "decision", ref: "decision-1", quote: "Ship it" }],
      },
    });
    const mentions = cleaned(
      paragraph(
        "mentions-1",
        { type: "mention", attrs: { id: "post-1", itemType: "post", text: "Secret plan" } },
        {
          type: "externalReference",
          attrs: { provider: "reintersect", identifier: "post:post-1", title: "Secret plan" },
        },
      ),
    );

    expect(table).toMatchObject({
      content: [{ content: [{ content: [{ type: "paragraph" }] }, { content: [{}] }] }],
    });
    expect(JSON.stringify(table)).not.toContain(CANARY);
    expect(chart).toMatchObject({ attrs: { sources: [] } });
    expect(JSON.stringify(mentions)).not.toContain("Secret plan");
  });
});
