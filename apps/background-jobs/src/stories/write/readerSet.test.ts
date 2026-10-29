import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadBlock } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryPassContext } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, memberStoryGate } from "@reintersect/effect/schema";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option } from "effect";
import { opGate, placePrivateInserts, privateAnchor, splitByGate } from "#stories/write/readerSet";
import {
  addHistory,
  block,
  deleteBlock,
  evidence,
  evidenceMap,
  indexed,
  insertChart,
  insertSection,
  OTHER_GATE,
  passContext,
  sentence,
  titleBlock,
} from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";

const CHAT = agentChatStoryGate("chat_1");

const MEMBER = memberStoryGate("member_a");

const PASS = StoryPass.Readers({ gates: [CHAT, MEMBER] });

const region = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const readBlock = (blockId: string, gate: StoryGate | null): StoryReadBlock => ({
  blockId,
  hash: `hash-${blockId}`,
  gate,
  origin: null,
  region: "body",
});

interface ReadOptions {
  readonly nodes: ReadonlyArray<StoryNodeJson>;
  readonly gates: ReadonlyArray<readonly [string, StoryGate | null]>;
}

const withRead = ({ nodes, gates }: ReadOptions): StoryPassContext =>
  passContext({
    pass: PASS,
    covered: (gate) => gate === null || gate === CHAT || gate === MEMBER,
    evidence: evidenceMap([
      evidence("e1"),
      evidence("e2", { gate: CHAT, provenance: { kind: "agent_message", ref: "m2", quote: null } }),
      evidence("e3", { gate: MEMBER }),
    ]),
    blocks: [
      titleBlock,
      block("p1", { region: "now" }),
      block("h1", { region: "history", gate: CHAT }),
    ],
    read: {
      doc: storyDocJson("Launch", ...nodes),
      blocks: Array.map(gates, ([blockId, gate]) => readBlock(blockId, gate)),
      coreSeq: 1,
    },
  });

const section = (blockId: string, gate: StoryGate) =>
  privateSection({ blockId, gate }, paragraph(`${blockId}p`, text("Private.")));

describe("privateAnchor", () => {
  it("places after the pass's own private sections at the end of the shared story", () => {
    const ctx = withRead({
      nodes: [
        region("rn", "now"),
        paragraph("p1", text("Shared Now.")),
        section("s1", CHAT),
        section("s2", OTHER_GATE),
        region("rh", "history"),
      ],
      gates: [
        ["rn", null],
        ["p1", null],
        ["s1", CHAT],
        ["s2", OTHER_GATE],
        ["rh", null],
      ],
    });

    expect(privateAnchor(ctx)).toStrictEqual(Option.some("s1"));
  });

  it("starts a new group after every other block when the pass has none at the end", () => {
    const ctx = withRead({
      nodes: [
        section("s0", CHAT),
        region("rn", "now"),
        paragraph("p1", text("Shared Now.")),
        paragraph("p2", text("A shared section a person moved here.")),
        section("s2", OTHER_GATE),
        region("rh", "history"),
      ],
      gates: [
        ["s0", CHAT],
        ["rn", null],
        ["p1", null],
        ["p2", null],
        ["s2", OTHER_GATE],
        ["rh", null],
      ],
    });

    expect(privateAnchor(ctx)).toStrictEqual(Option.some("s2"));
  });

  it("keeps the writer's anchor when the document has no History region", () => {
    const ctx = withRead({ nodes: [paragraph("p1", text("Shared."))], gates: [["p1", null]] });
    const ops = [insertSection("p1")];

    expect(privateAnchor(ctx)).toStrictEqual(Option.none());
    expect(placePrivateInserts(ctx, ops)).toStrictEqual(ops);
  });

  it("moves only sections, charts and message runs", () => {
    const ctx = withRead({
      nodes: [region("rn", "now"), paragraph("p1", text("Shared.")), region("rh", "history")],
      gates: [
        ["rn", null],
        ["p1", null],
        ["rh", null],
      ],
    });
    const history = addHistory({ sentences: [sentence("The trial moved.", "e2")] });

    expect(
      placePrivateInserts(ctx, [insertSection("title"), insertChart("title"), history]),
    ).toStrictEqual([
      { ...insertSection("title"), afterBlockId: "p1" },
      { ...insertChart("title"), afterBlockId: "p1" },
      history,
    ]);
  });
});

describe("splitByGate", () => {
  const ctx = withRead({ nodes: [], gates: [] });

  it("gives every op the one place its cites or targets belong to", () => {
    const chatEntry = addHistory({ sentences: [sentence("The copy changed.", "e2", "e1")] });
    const memberEntry = addHistory({ sentences: [sentence("The paywall moved.", "e3")] });
    const deletion = deleteBlock("h1");
    const shared = addHistory({ sentences: [sentence("The launch moved.", "e1")] });
    const split = splitByGate(ctx, indexed(chatEntry, memberEntry, deletion, shared));

    expect(Option.getOrNull(opGate(ctx, chatEntry))).toBe(CHAT);
    expect(
      Array.map(split.byGate, ({ gate, ops }) => [gate, Array.map(ops, ({ index }) => index)]),
    ).toStrictEqual([
      [CHAT, [0, 2]],
      [MEMBER, [1]],
    ]);
    expect(Array.map(split.unplaced, ({ index }) => index)).toStrictEqual([3]);
  });
});
