import type { StoryJsonValue, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { PurgeEvidenceRef, StoryAgentOp } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, Schema } from "effect";
import { gated, paragraph, privateSection, storyDoc, text } from "#testing/index";
import { blockIdsIn, locateBlock } from "./locate.ts";
import { appliedOf, childIds, nodeOf, region, run, TEAM } from "./testFixtures.ts";

interface PurgeOptions {
  readonly refs: Array.NonEmptyReadonlyArray<PurgeEvidenceRef>;
  readonly machineBlockIds?: ReadonlyArray<string>;
  readonly deletableBlockIds?: ReadonlyArray<string>;
  readonly withinBlockIds?: Array.NonEmptyReadonlyArray<string>;
}

interface PurgeRunOptions extends PurgeOptions {
  readonly isProtected?: (blockId: string) => boolean;
}

interface MessageRunOptions {
  readonly blockId: string;
  readonly source: StoryJsonValue;
  readonly messageIds: ReadonlyArray<string>;
}

const APP = "https://app.reintersect.com";

const message = (kind: string, ref: string) => ({ kind, ref, quote: null });

const provenance = (...sources: ReadonlyArray<StoryJsonValue>) => ({
  type: "provenance",
  attrs: { sources },
});

const cite = (value: string, ...sources: ReadonlyArray<StoryJsonValue>) =>
  text(value, provenance(...sources));

const callResource = (callId: string, via: StoryJsonValue) => ({
  kind: "resource",
  provider: "reintersect",
  ref: `reintersect:call:${callId}`,
  label: "Launch sync",
  url: `${APP}/calls/${callId}`,
  quote: "We ship Friday",
  via,
});

const reference = (identifier: string) => ({
  provider: "reintersect",
  identifier,
  url: `${APP}/reference/${identifier}`,
  title: "Launch thread",
});

const inlineReference = (identifier: string): StoryNodeJson => ({
  type: "externalReference",
  attrs: reference(identifier),
});

const referenceBlock = (blockId: string, identifier: string): StoryNodeJson => ({
  type: "referenceBlock",
  attrs: { blockId, ...reference(identifier) },
});

const messageRun = ({ blockId, source, messageIds }: MessageRunOptions): StoryNodeJson => ({
  type: STORY_NODE.messageRun,
  attrs: { blockId, source, messageIds },
});

const quote = (blockId: string, source: StoryJsonValue): StoryNodeJson => ({
  type: "quote",
  attrs: { blockId, source, anchor: null },
  content: [paragraph(`${blockId}-body`, text("Quoted words"))],
});

const chart = (blockId: string, sources: ReadonlyArray<StoryJsonValue>): StoryNodeJson => ({
  type: STORY_NODE.chart,
  attrs: { blockId, chart: { kind: "line" }, sources },
});

const purge = ({
  refs,
  machineBlockIds = [],
  deletableBlockIds = [],
  withinBlockIds,
}: PurgeOptions): StoryAgentOp => ({
  _tag: "purgeEvidence",
  refs,
  machineBlockIds,
  deletableBlockIds,
  ...(withinBlockIds === undefined ? {} : { withinBlockIds }),
});

const PURGE_ORIGIN = { kind: "purge" as const, writeId: "purge:story1:abc" };

const purgeRun = (doc: Node, { isProtected = () => false, ...options }: PurgeRunOptions) =>
  run({ doc, ops: [purge(options)], origin: PURGE_ORIGIN, options: { isProtected } });

const CHAT = { kind: "chatMessage", id: "c1" } as const;

const CIRCLE = { kind: "circle", teamId: "team1" };

const SourceRefsSchema = Schema.Array(Schema.Struct({ ref: Schema.String }));

const runs = (node: Node) =>
  Array.map(node.children, (child) => [
    child.textContent,
    Array.flatMap(child.marks, (mark) =>
      mark.type.name === "provenance"
        ? Array.map(
            Schema.decodeUnknownSync(SourceRefsSchema)(mark.attrs.sources),
            ({ ref }) => ref,
          )
        : [mark.type.name],
    ),
  ]);

const hasBlock = (doc: Node, blockId: string) => Option.isSome(locateBlock(doc, blockId));

describe("purgeEvidence", () => {
  it("strips a purged source from a person's sentence and never rewrites the words", () => {
    const doc = storyDoc(
      "T",
      paragraph(
        "p1",
        cite("Ship Friday.", message("chat_message", "c1")),
        text(" "),
        cite("Audit first.", message("chat_message", "c1"), message("decision", "d1")),
      ),
    );
    const { doc: next, results } = purgeRun(doc, { refs: [CHAT] });

    expect(nodeOf(next, "p1").textContent).toBe("Ship Friday. Audit first.");
    expect(runs(nodeOf(next, "p1"))).toEqual([
      ["Ship Friday. ", []],
      ["Audit first.", ["d1"]],
    ]);
    expect(appliedOf(results[0])).toMatchObject({ blockIds: ["p1"], inverse: [] });
  });

  it("drops a machine sentence whose only citation was purged and keeps the rest", () => {
    const doc = storyDoc(
      "T",
      paragraph(
        "w1",
        cite("Ship Friday.", message("chat_message", "c1")),
        text(" "),
        cite("Audit first.", message("decision", "d1")),
        text(" "),
        cite("Then launch.", message("chat_message", "c1"), message("decision", "d1")),
      ),
    );
    const { doc: next } = purgeRun(doc, { refs: [CHAT], machineBlockIds: ["w1"] });

    expect(runs(nodeOf(next, "w1"))).toEqual([
      ["Audit first.", ["d1"]],
      [" ", []],
      ["Then launch.", ["d1"]],
    ]);
  });

  it("removes a machine block nobody edited once every cited sentence is gone, lead included", () => {
    const doc = storyDoc(
      "T",
      region("r1", "history"),
      paragraph("h1", text("Oct 23, 2026: "), cite("Ship Friday.", message("reply", "c1"))),
      paragraph("h2", text("Oct 24, 2026: "), cite("Audit first.", message("decision", "d1"))),
    );
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT],
      machineBlockIds: ["h1", "h2"],
      deletableBlockIds: ["h1", "h2"],
    });

    expect(childIds(next)).toEqual([null, "r1", "h2"]);
  });

  it("only drops sentences from a machine block a person once edited, never the block", () => {
    const doc = storyDoc(
      "T",
      region("r1", "history"),
      paragraph("h1", text("Oct 23, 2026: "), cite("Ship Friday.", message("reply", "c1"))),
    );
    const { doc: next } = purgeRun(doc, { refs: [CHAT], machineBlockIds: ["h1"] });

    expect(childIds(next)).toEqual([null, "r1", "h1"]);
    expect(runs(nodeOf(next, "h1"))).toEqual([["Oct 23, 2026:", []]]);
  });

  it("keeps words a person typed before the first cited sentence of a block they edited", () => {
    const doc = storyDoc(
      "T",
      paragraph("w1", text("I think "), cite("Ship Friday.", message("chat_message", "c1"))),
    );
    const { doc: next } = purgeRun(doc, { refs: [CHAT], machineBlockIds: ["w1"] });

    expect(runs(nodeOf(next, "w1"))).toEqual([["I think", []]]);
  });

  it("never deletes a block it was told it may delete unless it is also machine-written", () => {
    const doc = storyDoc("T", paragraph("p1", cite("Ship Friday.", message("chat_message", "c1"))));
    const { doc: next } = purgeRun(doc, { refs: [CHAT], deletableBlockIds: ["p1"] });

    expect(runs(nodeOf(next, "p1"))).toEqual([["Ship Friday.", []]]);
  });

  it("keeps words a person added to a machine block after its cited sentences", () => {
    const doc = storyDoc(
      "T",
      paragraph("w1", cite("Ship Friday.", message("chat_message", "c1")), text(" I agree.")),
    );
    const { doc: next } = purgeRun(doc, { refs: [CHAT], machineBlockIds: ["w1"] });

    expect(runs(nodeOf(next, "w1"))).toEqual([["I agree.", []]]);
  });

  it("treats a claimed machine block the owner protects as a person's block", () => {
    const doc = storyDoc("T", paragraph("w1", cite("Ship Friday.", message("chat_message", "c1"))));
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT],
      machineBlockIds: ["w1"],
      isProtected: () => true,
    });

    expect(runs(nodeOf(next, "w1"))).toEqual([["Ship Friday.", []]]);
  });

  it("never drops sentences from a block nobody claimed as machine-written", () => {
    const doc = storyDoc("T", paragraph("p1", cite("Ship Friday.", message("chat_message", "c1"))));
    const { doc: next } = purgeRun(doc, { refs: [CHAT], machineBlockIds: ["other"] });

    expect(runs(nodeOf(next, "p1"))).toEqual([["Ship Friday.", []]]);
  });

  it("matches every provenance message kind under the ref kind the citation index uses", () => {
    const kinds = [
      ["post", "conversation"],
      ["reply", "chatMessage"],
      ["chat_message", "chatMessage"],
      ["dm_message", "dmMessage"],
      ["agent_message", "agentMessage"],
      ["coding_session", "codingSession"],
      ["decision", "decision"],
      ["resolution_note", "decision"],
    ] as const;
    const doc = storyDoc(
      "T",
      ...Array.map(kinds, ([source], index) =>
        paragraph(`p${index}`, cite(`Line ${index}.`, message(source, `ref${index}`))),
      ),
    );
    const { doc: next } = purgeRun(doc, {
      refs: Array.map(kinds, ([, kind], index): PurgeEvidenceRef => ({ kind, id: `ref${index}` })),
    });

    expect(Array.map(Array.drop(next.children, 1), (block) => runs(block))).toEqual(
      Array.map(kinds, (_, index) => [[`Line ${index}.`, []]]),
    );
  });

  it("removes resource sources that cite a purged call or came through a purged message", () => {
    const doc = storyDoc(
      "T",
      paragraph(
        "p1",
        cite("Ship", callResource("call1", null)),
        text(" "),
        cite("after the audit", callResource("call2", message("chat_message", "c1"))),
      ),
    );
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT, { kind: "call", id: "call1" }],
    });

    expect(runs(nodeOf(next, "p1"))).toEqual([["Ship after the audit", []]]);
  });

  it("removes purged ids from a message run and deletes a run left empty", () => {
    const doc = storyDoc(
      "T",
      messageRun({ blockId: "m1", source: CIRCLE, messageIds: ["c1", "c2"] }),
      messageRun({ blockId: "m2", source: CIRCLE, messageIds: ["c1"] }),
      messageRun({
        blockId: "m3",
        source: { kind: "dm", memberIds: ["alice", "bob"] },
        messageIds: ["c1"],
      }),
      messageRun({
        blockId: "m4",
        source: { kind: "agentChat", conversationId: "chat1" },
        messageIds: ["e1", "e2"],
      }),
      messageRun({
        blockId: "m5",
        source: { kind: "agentChat", conversationId: "chat2" },
        messageIds: ["e3"],
      }),
    );
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT, { kind: "agentMessage", id: "e1" }, { kind: "agentChat", id: "chat2" }],
    });

    expect(childIds(next)).toEqual([null, "m1", "m3", "m4"]);
    expect(nodeOf(next, "m1").attrs.messageIds).toEqual(["c2"]);
    expect(nodeOf(next, "m3").attrs.messageIds).toEqual(["c1"]);
    expect(nodeOf(next, "m4").attrs.messageIds).toEqual(["e2"]);
  });

  it("removes quotes and reference nodes that target a purged ref, inline references too", () => {
    const doc = storyDoc(
      "T",
      quote("q1", { kind: "post", id: "post1" }),
      quote("q2", { kind: "callMessage", callId: "call1" }),
      quote("q3", { kind: "reply", id: "c9" }),
      referenceBlock("rb1", "post:post1"),
      referenceBlock("rb2", "decision:d9"),
      paragraph("p1", text("See "), inlineReference("message:c1"), text(" for context.")),
    );
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT, { kind: "conversation", id: "post1" }, { kind: "call", id: "call1" }],
    });

    expect(childIds(next)).toEqual([null, "q3", "rb2", "p1"]);
    expect(nodeOf(next, "p1").textContent).toBe("See  for context.");
  });

  it("removes purged chart sources and keeps the chart", () => {
    const doc = storyDoc(
      "T",
      chart("ch1", [message("chat_message", "c1"), message("decision", "d1")]),
    );
    const { doc: next } = purgeRun(doc, { refs: [CHAT] });

    expect(nodeOf(next, "ch1").attrs.sources).toEqual([message("decision", "d1")]);
  });

  it("drops a machine chart whose sources include a purged ref, nested ones too", () => {
    const doc = storyDoc(
      "T",
      chart("ch1", [message("chat_message", "c1"), message("decision", "d1")]),
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("sp1", text("Team plan.")),
        chart("ch2", [message("chat_message", "c1")]),
      ),
      chart("ch3", [message("decision", "d1")]),
    );
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT],
      machineBlockIds: ["ch1", "ch2", "ch3"],
    });

    expect(hasBlock(next, "ch1")).toBe(false);
    expect(hasBlock(next, "ch2")).toBe(false);
    expect(childIds(nodeOf(next, "s1"))).toEqual(["sp1"]);
    expect(nodeOf(next, "ch3").attrs.sources).toEqual([message("decision", "d1")]);
  });

  it("purges gated content inside a private section and drops a section left empty", () => {
    const doc = storyDoc(
      "T",
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("sp1", gated("Team plan ", TEAM), cite("ships Friday.", message("reply", "c1"))),
      ),
      privateSection({ blockId: "s2", gate: TEAM }, quote("q1", { kind: "reply", id: "c1" })),
    );
    const { doc: next } = purgeRun(doc, { refs: [CHAT] });

    expect(childIds(next)).toEqual([null, "s1"]);
    expect(runs(nodeOf(next, "sp1"))).toEqual([
      ["Team plan ", ["gate"]],
      ["ships Friday.", []],
    ]);
  });

  it("leaves the title, region markers and unrelated blocks alone", () => {
    const doc = storyDoc(
      "Launch",
      region("r1", "now"),
      paragraph("p1", cite("Audit first.", message("decision", "d1"))),
      region("r2", "history"),
    );
    const { doc: next, results } = purgeRun(doc, { refs: [CHAT], machineBlockIds: ["p1"] });

    expect(next.eq(doc)).toBe(true);
    expect(appliedOf(results[0])).toMatchObject({ blockIds: [], before: [], after: [] });
  });

  it("is idempotent", () => {
    const doc = storyDoc(
      "T",
      paragraph("w1", cite("Ship Friday.", message("chat_message", "c1")), text(" ")),
      paragraph("p1", cite("Audit first.", message("chat_message", "c1"))),
      messageRun({ blockId: "m1", source: CIRCLE, messageIds: ["c1", "c2"] }),
    );
    const options = {
      refs: [CHAT],
      machineBlockIds: ["w1"],
      deletableBlockIds: ["w1"],
    } satisfies PurgeOptions;
    const once = purgeRun(doc, options);
    const twice = purgeRun(once.doc, options);

    expect(once.doc.eq(doc)).toBe(false);
    expect(hasBlock(once.doc, "w1")).toBe(false);
    expect(twice.doc.eq(once.doc)).toBe(true);
    expect(appliedOf(twice.results[0]).blockIds).toEqual([]);
  });

  it("never offers an inverse that could restore purged evidence", () => {
    const doc = storyDoc(
      "T",
      paragraph("w1", cite("Ship Friday.", message("chat_message", "c1"))),
      quote("q1", { kind: "reply", id: "c1" }),
    );
    const { results } = purgeRun(doc, {
      refs: [CHAT],
      machineBlockIds: ["w1"],
      deletableBlockIds: ["w1"],
    });

    expect(appliedOf(results[0]).inverse).toEqual([]);
    expect(Array.map(appliedOf(results[0]).before, (json) => json.attrs?.blockId)).toEqual([
      "w1",
      "q1",
    ]);
  });

  it("rejects every op of a purge write that carries any other op", () => {
    const doc = storyDoc("T", paragraph("p1", cite("Ship Friday.", message("chat_message", "c1"))));
    const { doc: next, results } = run({
      doc,
      ops: [
        purge({ refs: [CHAT] }),
        { _tag: "insertBlocks", after: "end", blocks: [paragraph(null, text("New"))], gate: null },
      ],
      origin: PURGE_ORIGIN,
    });

    expect(results).toMatchObject([
      { _tag: "rejected", reason: "invalidContent" },
      { _tag: "rejected", reason: "invalidContent" },
    ]);
    expect(next.eq(doc)).toBe(true);
  });

  it("rejects a purge op inside an agent write", () => {
    const doc = storyDoc("T", paragraph("p1", cite("Ship Friday.", message("chat_message", "c1"))));
    const { doc: next, results } = run({ doc, ops: [purge({ refs: [CHAT] })] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
    expect(next.eq(doc)).toBe(true);
  });

  it("keeps every block id it does not delete", () => {
    const doc = storyDoc(
      "T",
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("sp1", cite("Ship Friday.", message("chat_message", "c1"))),
        paragraph("sp2", text("Plain words.")),
      ),
    );
    const { doc: next } = purgeRun(doc, {
      refs: [CHAT],
      machineBlockIds: ["sp1"],
      deletableBlockIds: ["sp1"],
    });

    expect(blockIdsIn(nodeOf(next, "s1"))).toEqual(["s1", "sp2"]);
  });
});

describe("purgeEvidence within blocks", () => {
  const scopedDoc = () =>
    storyDoc(
      "T",
      paragraph("p1", cite("Ship Friday.", message("chat_message", "c1"))),
      privateSection(
        { blockId: "s1", gate: TEAM },
        paragraph("sp1", cite("Audit first.", message("chat_message", "c1"))),
        paragraph("sp2", cite("Then launch.", message("chat_message", "c1"))),
      ),
    );

  it("leaves a matching citation outside the scope alone", () => {
    const { doc: next } = purgeRun(scopedDoc(), { refs: [CHAT], withinBlockIds: ["sp1"] });

    expect(runs(nodeOf(next, "p1"))).toEqual([["Ship Friday.", ["c1"]]]);
  });

  it("removes every matching citation inside the scoped block's top-level subtree", () => {
    const { doc: next } = purgeRun(scopedDoc(), { refs: [CHAT], withinBlockIds: ["sp1"] });

    expect(runs(nodeOf(next, "sp1"))).toEqual([["Audit first.", []]]);
    expect(runs(nodeOf(next, "sp2"))).toEqual([["Then launch.", []]]);
  });

  it("sweeps the whole doc when no scope is given", () => {
    const { doc: next } = purgeRun(scopedDoc(), { refs: [CHAT] });

    expect(runs(nodeOf(next, "p1"))).toEqual([["Ship Friday.", []]]);
    expect(runs(nodeOf(next, "sp1"))).toEqual([["Audit first.", []]]);
  });
});
