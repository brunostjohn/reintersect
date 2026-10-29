import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryOp } from "#stories/write/contract";
import type { StoryBlockView, StoryPassContext } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import {
  type StoryReadBlock,
  type StoryReadResult,
  storyTitleHash,
  visibleBlockHash,
} from "@reintersect/story-doc";
import {
  gated,
  paragraph,
  privateSection,
  storyDocJson,
  storyTitle,
  text,
} from "@reintersect/story-doc/testing";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_HISTORY_AT_ATTR,
  STORY_HISTORY_UNTIL_ATTR,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, Option, pipe, Schema } from "effect";
import { compileOp } from "#stories/write/compile";
import {
  addGatedNowSentence,
  addHistory,
  block,
  CIRCLE_GATE,
  DEFAULT_EVIDENCE,
  deleteBlock,
  evidence,
  evidenceMap,
  foldHistory,
  gatePass,
  insertMessageRun,
  insertSection,
  OTHER_GATE,
  PAIR_GATE,
  PUBLIC_TEAM_ID,
  passContext,
  QUOTABLE_EVIDENCE,
  retitle,
  reviseBlock,
  rewriteNow,
  sentence,
  setStatus,
  paragraph as storyParagraph,
  utc,
} from "#stories/write/testFixtures";

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const blockIdsOf = (node: StoryNodeJson): ReadonlyArray<string> => [
  ...Option.toArray(Schema.decodeUnknownOption(Schema.String)(node.attrs?.[STORY_BLOCK_ID_ATTR])),
  ...Array.flatMap(node.content ?? [], blockIdsOf),
];

const readOf = (...nodes: ReadonlyArray<StoryNodeJson>): StoryReadResult => ({
  doc: storyDocJson("Launch", ...nodes),
  blocks: pipe(
    Array.flatMap(nodes, blockIdsOf),
    Array.map(
      (blockId): StoryReadBlock => ({
        blockId,
        hash: `hash_${blockId}`,
        gate: null,
        origin: null,
        region: "body",
      }),
    ),
  ),
  coreSeq: 1,
});

const LAUNCH_SOURCE = { kind: "post", ref: "post_e1", quote: null };

const launchParagraph = {
  type: "paragraph",
  attrs: { blockId: null },
  content: [
    {
      type: "text",
      text: "The launch moved to Friday.",
      marks: [{ type: "provenance", attrs: { sources: [LAUNCH_SOURCE] } }],
    },
  ],
};

const LAUNCH_MARKS = launchParagraph.content[0]?.marks ?? [];

const HIDDEN: StoryNodeJson = {
  type: STORY_NODE.hiddenInline,
  attrs: { id: "abcdefghijklmnopqrstuv" },
};

const AUDIENCE_GATES = { passGate: null, sectionGate: null };

const nowBlock = (blockId: string) => block(blockId, { region: "now" });

const historyBlock = (blockId: string, overrides: Partial<StoryBlockView> = {}) =>
  block(blockId, { region: "history", ...overrides });

const N2 = paragraph("n2", text("Shared part. "), gated("Circle part.", CIRCLE_GATE));

const NOW_READ = readOf(
  marker("rn", "now"),
  paragraph("n1", text("Old now.")),
  N2,
  marker("rh", "history"),
  paragraph("h1", text("Sep 1, 2026: The plan started.")),
  paragraph("h2", text("Sep 9, 2026: The plan grew.")),
);

const compiled = (ctx: StoryPassContext, op: StoryOp) =>
  compileOp({ ctx, at: { index: 0, op }, chart: Option.none() });

const steps = (outcome: ReturnType<typeof compiled>) =>
  Either.match(outcome, {
    onLeft: ({ reason }) => ({ dropped: reason }),
    onRight: ({ primary, cleanup }) => ({ primary, cleanup }),
  });

describe("compileOp", () => {
  it("rewrites Now around the private run it keeps in place and deletes the rest last", () => {
    const ctx = passContext({ read: NOW_READ, blocks: [nowBlock("n1"), nowBlock("n2")] });
    const op = rewriteNow({
      paragraphs: [storyParagraph(sentence("The launch moved to Friday. ⟪1⟫", "e1"))],
    });

    expect(steps(compiled(ctx, op))).toStrictEqual({
      primary: [
        {
          _tag: "replaceSegments",
          blockId: "n2",
          expectedHash: visibleBlockHash(N2, AUDIENCE_GATES),
          segments: [
            [{ type: "text", text: "The launch moved to Friday. ", marks: LAUNCH_MARKS }],
            [],
          ],
        },
      ],
      cleanup: [{ _tag: "deleteBlock", blockId: "n1", expectedHash: "hash_n1" }],
    });
  });

  it("puts a new Now paragraph before the block holding private text when the rewrite opens with it", () => {
    const ctx = passContext({ read: NOW_READ, blocks: [nowBlock("n1"), nowBlock("n2")] });
    const op = rewriteNow({
      paragraphs: [
        storyParagraph(sentence("The launch moved to Friday.", "e1")),
        storyParagraph(sentence("The launch moved to Friday. ⟪1⟫", "e1")),
      ],
    });

    expect(steps(compiled(ctx, op))).toMatchObject({
      primary: [
        {
          _tag: "insertBlocks",
          after: { blockId: "n1" },
          blocks: [launchParagraph],
          gate: null,
        },
        { _tag: "replaceSegments", blockId: "n2" },
      ],
      cleanup: [{ _tag: "deleteBlock", blockId: "n1", expectedHash: "hash_n1" }],
    });
  });

  it("never rewrites Now when the private run's marker is missing", () => {
    const ctx = passContext({ read: NOW_READ, blocks: [nowBlock("n1"), nowBlock("n2")] });

    expect(steps(compiled(ctx, rewriteNow()))).toStrictEqual({ dropped: "unsupported" });
  });

  it("inserts a fresh Now after the Now marker when the writer has no Now yet", () => {
    const ctx = passContext({ read: readOf(marker("rn", "now"), marker("rh", "history")) });

    expect(steps(compiled(ctx, rewriteNow()))).toStrictEqual({
      primary: [
        { _tag: "insertBlocks", after: { blockId: "rn" }, blocks: [launchParagraph], gate: null },
      ],
      cleanup: [],
    });
  });

  it("adds a second Now paragraph after the replaced one", () => {
    const ctx = passContext({ read: NOW_READ, blocks: [nowBlock("n1")] });
    const op = rewriteNow({
      paragraphs: [
        storyParagraph(sentence("The launch moved to Friday.", "e1")),
        storyParagraph(sentence("The launch moved to Friday.", "e1")),
      ],
    });

    expect(steps(compiled(ctx, op))).toStrictEqual({
      primary: [
        { _tag: "replaceBlock", blockId: "n1", expectedHash: "hash_n1", block: launchParagraph },
        {
          _tag: "insertBlocks",
          after: { blockId: "n1" },
          blocks: [launchParagraph],
          gate: null,
        },
      ],
      cleanup: [],
    });
  });

  it("adds a History entry at the end under the gate of a gate pass, its date stored as data", () => {
    const ctx = passContext({ pass: gatePass, read: NOW_READ });

    expect(steps(compiled(ctx, addHistory()))).toStrictEqual({
      primary: [
        {
          _tag: "insertBlocks",
          after: "end",
          blocks: [
            {
              ...launchParagraph,
              attrs: {
                blockId: null,
                [STORY_HISTORY_AT_ATTR]: "2026-10-23",
                [STORY_HISTORY_UNTIL_ATTR]: null,
              },
            },
          ],
          gate: CIRCLE_GATE,
        },
      ],
      cleanup: [],
    });
  });

  it("stores the whole period a fold covers on the folded entry", () => {
    const ctx = passContext({
      read: NOW_READ,
      blocks: [
        historyBlock("h1", {
          dated: { at: utc("2026-09-03T00:00:00.000Z"), until: Option.none() },
        }),
        historyBlock("h2", {
          dated: { at: utc("2026-09-20T00:00:00.000Z"), until: Option.none() },
        }),
      ],
    });

    expect(steps(compiled(ctx, foldHistory(["h1", "h2"])))).toMatchObject({
      primary: [
        {
          _tag: "replaceBlock",
          blockId: "h1",
          block: {
            attrs: {
              [STORY_HISTORY_AT_ATTR]: "2026-09-01",
              [STORY_HISTORY_UNTIL_ATTR]: "2026-09-30",
            },
            content: [{ type: "text", text: "The team planned the launch." }],
          },
        },
      ],
    });
  });

  it("keeps a History entry's dates when the writer revises it", () => {
    const ctx = passContext({
      read: NOW_READ,
      blocks: [
        historyBlock("h1", {
          dated: { at: utc("2026-09-01T00:00:00.000Z"), until: Option.none() },
        }),
      ],
    });

    expect(steps(compiled(ctx, reviseBlock("h1")))).toStrictEqual({
      primary: [
        {
          _tag: "replaceBlock",
          blockId: "h1",
          expectedHash: "hash_h1",
          block: {
            ...launchParagraph,
            attrs: {
              blockId: null,
              [STORY_HISTORY_AT_ATTR]: "2026-09-01",
              [STORY_HISTORY_UNTIL_ATTR]: null,
            },
          },
        },
      ],
      cleanup: [],
    });
  });

  it("folds History by replacing the first entry and deleting the others only after", () => {
    const ctx = passContext({
      read: NOW_READ,
      blocks: [historyBlock("h1"), historyBlock("h2")],
    });
    const outcome = steps(compiled(ctx, foldHistory(["h2", "h1"])));

    expect(outcome).toMatchObject({
      primary: [{ _tag: "replaceBlock", blockId: "h1", expectedHash: "hash_h1" }],
      cleanup: [{ _tag: "deleteBlock", blockId: "h2", expectedHash: "hash_h2" }],
    });
  });

  it("folds History into the one entry holding private text, keeping that text in place", () => {
    const h2 = paragraph("h2", text("Sep 9, 2026: The plan grew"), HIDDEN, text("."));
    const ctx = passContext({
      read: readOf(marker("rh", "history"), paragraph("h1", text("Sep 1, 2026: Started.")), h2),
      blocks: [
        historyBlock("h1", { sentences: [{ text: "Sep 1, 2026: Started.", cites: [] }] }),
        historyBlock("h2", { sentences: [{ text: "Sep 9, 2026: The plan grew.", cites: [] }] }),
      ],
    });
    const op = foldHistory(["h1", "h2"], {
      sentences: [sentence("The team planned the launch⟪1⟫.", "a1")],
    });

    expect(steps(compiled(ctx, op))).toMatchObject({
      primary: [
        {
          _tag: "replaceSegments",
          blockId: "h2",
          expectedHash: visibleBlockHash(h2, AUDIENCE_GATES),
          segments: [[{ text: "The team planned the launch" }], [{ text: "." }]],
        },
      ],
      cleanup: [{ _tag: "deleteBlock", blockId: "h1", expectedHash: "hash_h1" }],
    });
  });

  it("refuses a fold of two entries that both hold private text", () => {
    const ctx = passContext({
      read: readOf(
        marker("rh", "history"),
        paragraph("h1", text("Started"), HIDDEN, text(".")),
        paragraph("h2", text("Grew"), gated(" for Design", CIRCLE_GATE), text(".")),
      ),
      blocks: [historyBlock("h1"), historyBlock("h2")],
    });

    expect(
      steps(
        compiled(
          ctx,
          foldHistory(["h1", "h2"], { sentences: [sentence("Planned⟪1⟫ and grew⟪2⟫.", "a1")] }),
        ),
      ),
    ).toStrictEqual({ dropped: "unsupported" });
  });

  it("revises a gated section by rewriting the paragraphs inside it", () => {
    const read = readOf(
      marker("rn", "now"),
      privateSection(
        { blockId: "s1", gate: CIRCLE_GATE },
        { type: "heading", attrs: { blockId: "s1h", level: 2 }, content: [text("Beta")] },
        paragraph("s1p", text("Old private text.")),
      ),
    );
    const ctx = passContext({
      pass: gatePass,
      read,
      blocks: [block("s1", { kind: STORY_NODE.privateSection, gate: CIRCLE_GATE })],
    });

    expect(steps(compiled(ctx, reviseBlock("s1")))).toStrictEqual({
      primary: [
        { _tag: "replaceBlock", blockId: "s1p", expectedHash: "hash_s1p", block: launchParagraph },
      ],
      cleanup: [],
    });
  });

  it("appends a gated sentence to the end of the writer's last shared Now paragraph", () => {
    const ctx = passContext({
      pass: gatePass,
      read: NOW_READ,
      blocks: [nowBlock("n1"), nowBlock("n2")],
    });
    const outcome = steps(
      compiled(ctx, addGatedNowSentence({ sentence: sentence("Beta first.", "e4") })),
    );

    expect(outcome).toStrictEqual({
      primary: [
        {
          _tag: "insertInline",
          blockId: "n2",
          expectedHash: "hash_n2",
          at: "end",
          content: [
            { type: "text", text: " " },
            {
              type: "text",
              text: "Beta first.",
              marks: [
                {
                  type: "provenance",
                  attrs: {
                    sources: [{ kind: "post", ref: "post_e4", quote: null }],
                  },
                },
              ],
            },
          ],
          gate: CIRCLE_GATE,
        },
      ],
      cleanup: [],
    });
  });

  it("inserts a section after the title at the start of the body", () => {
    const ctx = passContext({ read: NOW_READ });

    expect(steps(compiled(ctx, insertSection("title")))).toMatchObject({
      primary: [{ _tag: "insertBlocks", after: "start", gate: null }],
      cleanup: [],
    });
  });

  it("maps a retitle to setTitle and leaves the status to the database", () => {
    const ctx = passContext({ read: NOW_READ });

    expect(steps(compiled(ctx, retitle()))).toStrictEqual({
      primary: [
        {
          _tag: "setTitle",
          emoji: "\u{1F680}",
          title: "Mobile launch",
          expectedHash: storyTitleHash(storyTitle("Launch")),
        },
      ],
      cleanup: [],
    });
    expect(steps(compiled(passContext(), retitle()))).toStrictEqual({ dropped: "unsupported" });
    expect(steps(compiled(ctx, setStatus()))).toStrictEqual({ primary: [], cleanup: [] });
  });

  it("keeps the shared status and title out of a gate pass", () => {
    const ctx = passContext({ pass: gatePass, read: NOW_READ });

    expect(steps(compiled(ctx, setStatus()))).toStrictEqual({ dropped: "unsupported" });
    expect(steps(compiled(ctx, retitle()))).toStrictEqual({ dropped: "unsupported" });
  });

  it("revises a paragraph around private text and keeps that text where it was", () => {
    const p1 = paragraph("p1", text("We ship Friday"), HIDDEN, text(" to the client."));
    const ctx = passContext({ read: readOf(p1), blocks: [block("p1")] });

    expect(
      steps(
        compiled(
          ctx,
          reviseBlock("p1", {
            paragraphs: [storyParagraph(sentence("We ship on Friday⟪1⟫ for the client.", "e1"))],
          }),
        ),
      ),
    ).toStrictEqual({
      primary: [
        {
          _tag: "replaceSegments",
          blockId: "p1",
          expectedHash: visibleBlockHash(p1, AUDIENCE_GATES),
          segments: [
            [{ type: "text", text: "We ship on Friday", marks: LAUNCH_MARKS }],
            [{ type: "text", text: " for the client.", marks: LAUNCH_MARKS }],
          ],
        },
      ],
      cleanup: [],
    });
  });

  it("revises a heading around another gate's run the same way", () => {
    const h1 = {
      type: "heading",
      attrs: { blockId: "hd1", level: 2 },
      content: [text("Beta "), gated("for Design", CIRCLE_GATE), text(" plan")],
    };
    const ctx = passContext({ read: readOf(h1), blocks: [block("hd1", { kind: "heading" })] });

    expect(
      steps(
        compiled(
          ctx,
          reviseBlock("hd1", { paragraphs: [storyParagraph(sentence("New ⟪1⟫ plan", "e1"))] }),
        ),
      ),
    ).toStrictEqual({
      primary: [
        {
          _tag: "replaceSegments",
          blockId: "hd1",
          expectedHash: visibleBlockHash(h1, AUDIENCE_GATES),
          segments: [[{ type: "text", text: "New " }], [{ type: "text", text: " plan" }]],
        },
      ],
      cleanup: [],
    });
  });

  it("never moves private text when a revision loses its marker or a section holds some", () => {
    const p1 = paragraph("p1", text("We ship Friday"), HIDDEN, text(" to the client."));
    const section = privateSection(
      { blockId: "s1", gate: CIRCLE_GATE },
      paragraph("s1p", text("Ours. "), gated("Theirs.", OTHER_GATE)),
    );

    expect(
      steps(compiled(passContext({ read: readOf(p1), blocks: [block("p1")] }), reviseBlock("p1"))),
    ).toStrictEqual({ dropped: "unsupported" });
    expect(
      steps(
        compiled(
          passContext({
            pass: gatePass,
            read: readOf(section),
            blocks: [block("s1", { kind: STORY_NODE.privateSection, gate: CIRCLE_GATE })],
          }),
          reviseBlock("s1"),
        ),
      ),
    ).toStrictEqual({ dropped: "unsupported" });
  });

  describe("message runs", () => {
    const QUOTABLE = evidenceMap([...DEFAULT_EVIDENCE, ...QUOTABLE_EVIDENCE]);

    const runNode = (source: unknown, messageIds: ReadonlyArray<string>) => ({
      type: STORY_NODE.messageRun,
      attrs: { blockId: null, source, messageIds },
    });

    it("inserts the narration and then the quoted messages in time order", () => {
      const ctx = passContext({ read: NOW_READ, evidence: QUOTABLE });

      expect(steps(compiled(ctx, insertMessageRun("title")))).toMatchObject({
        primary: [
          {
            _tag: "insertBlocks",
            after: "start",
            blocks: [
              { type: "paragraph", content: [{ text: "The team settled on a Friday beta." }] },
              runNode({ kind: "circle", teamId: PUBLIC_TEAM_ID }, ["reply_7", "reply_6"]),
            ],
            gate: null,
          },
        ],
        cleanup: [],
      });
    });

    it("opens a section when the run has a heading, and binds a DM run to its pair", () => {
      const ctx = passContext({ read: NOW_READ, evidence: QUOTABLE });
      const op = insertMessageRun("title", {
        heading: "Timing",
        narration: sentence("Ana had doubts about Friday.", "e8"),
        messages: ["e8"],
      });

      expect(steps(compiled(ctx, op))).toMatchObject({
        primary: [
          {
            _tag: "insertBlocks",
            blocks: [
              { type: "heading" },
              { type: "paragraph" },
              runNode({ kind: "dm", memberIds: ["member_a", "member_b"] }, ["dm_8"]),
            ],
            gate: PAIR_GATE,
          },
        ],
      });
    });

    it("drops a run whose messages can't be quoted or come from two places", () => {
      const ctx = passContext({ read: NOW_READ, evidence: QUOTABLE });

      expect(steps(compiled(ctx, insertMessageRun("title", { messages: ["e1"] })))).toStrictEqual({
        dropped: "unsupported",
      });
      expect(
        steps(compiled(ctx, insertMessageRun("title", { messages: ["e6", "e8"] }))),
      ).toStrictEqual({ dropped: "unsupported" });
    });
  });

  it("turns a cited title into a reference chip and a cited author's name into a mention", () => {
    const reference = {
      type: "externalReference",
      attrs: { provider: "reintersect", identifier: "post:post_1", url: "u", title: "Beta plan" },
    };
    const mention = {
      type: "mention",
      attrs: {
        itemType: "person",
        id: "member_a",
        text: "Ana Lima",
        emoji: null,
        contextLabel: null,
      },
    };
    const ctx = passContext({
      read: NOW_READ,
      evidence: evidenceMap([evidence("e1", { authorMemberId: "member_a" })]),
      inlineLinks: [
        { keys: ["e1"], text: "Beta plan", matchCase: false, node: reference },
        { keys: ["e1"], text: "Ana Lima", matchCase: true, node: mention },
        { keys: ["e9"], text: "Friday", matchCase: true, node: mention },
      ],
    });
    const op = insertSection("title", {
      heading: null,
      paragraphs: [storyParagraph(sentence("Ana Lima moved the beta plan to Friday.", "e1"))],
    });

    expect(steps(compiled(ctx, op))).toMatchObject({
      primary: [
        {
          _tag: "insertBlocks",
          blocks: [
            {
              type: "paragraph",
              content: [
                { ...mention, marks: LAUNCH_MARKS },
                { type: "text", text: " moved the ", marks: LAUNCH_MARKS },
                { ...reference, marks: LAUNCH_MARKS },
                { type: "text", text: " to Friday.", marks: LAUNCH_MARKS },
              ],
            },
          ],
        },
      ],
    });
  });

  it("drops ops it can't express: gated Now sentences and blocks the read never saw", () => {
    const ctx = passContext({
      pass: gatePass,
      read: NOW_READ,
      blocks: [block("n2#g1", { region: "now", kind: "gatedSentence", gate: CIRCLE_GATE })],
    });

    expect(steps(compiled(ctx, deleteBlock("n2#g1")))).toStrictEqual({ dropped: "unsupported" });
    expect(steps(compiled(ctx, reviseBlock("n2#g1")))).toStrictEqual({ dropped: "unsupported" });
    expect(steps(compiled(ctx, deleteBlock("missing")))).toStrictEqual({ dropped: "unsupported" });
  });
});
