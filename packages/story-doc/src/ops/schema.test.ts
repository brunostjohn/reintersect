import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { paragraph, text } from "#testing/index";
import { StoryHumanEditSessionSchema } from "./editSession.ts";
import { StoryOpResultSchema, StoryReadResultSchema, StoryWriteRequestSchema } from "./schema.ts";

const decodeRequest = Schema.decodeUnknownEither(StoryWriteRequestSchema, {
  onExcessProperty: "error",
});

const ORIGIN = {
  kind: "agent",
  writeId: "w1",
  passGate: "circle:team1",
  revisionId: null,
  steerId: null,
  requestedByMemberId: null,
};

const SESSION = {
  storyId: "story1",
  blockId: "p1",
  memberIds: ["member1"],
  attribution: "exact",
  sigHash: "sig1",
  gate: null,
  region: "now",
  startedAt: 1000,
  endedAt: 2000,
  before: null,
  after: paragraph("p1", text("Edited.")),
  createdFromScratch: true,
};

describe("StoryWriteRequestSchema", () => {
  it("decodes every op shape", () => {
    const result = decodeRequest({
      origin: ORIGIN,
      durability: "persisted",
      ops: [
        { _tag: "insertBlocks", after: "start", blocks: [paragraph(null)], gate: null },
        { _tag: "replaceBlock", blockId: "p1", expectedHash: "h", block: paragraph("p1") },
        { _tag: "replaceSegments", blockId: "p1", expectedHash: "h", segments: [[], [text("a")]] },
        { _tag: "deleteBlock", blockId: "p1", expectedHash: "h" },
        { _tag: "moveBlock", blockId: "p1", expectedHash: "h", after: { blockId: "p2" } },
        {
          _tag: "insertInline",
          blockId: "p1",
          expectedHash: "h",
          at: { exact: "a", prefix: "", suffix: "", start: 0 },
          content: [text("b")],
          gate: "pair:alice:bob",
        },
        { _tag: "setTitle", emoji: null, title: "T" },
        { _tag: "streamText", streamId: "st1", after: "end", seq: 0, text: "", done: false },
        { _tag: "commitStream", streamId: "st1", blocks: [] },
        { _tag: "cancelStream", streamId: "st1" },
        {
          _tag: "revertWrite",
          writeId: "w0",
          changes: [
            { _tag: "removeBlock", blockId: "a1", expectedHash: "h" },
            {
              _tag: "reinsertBlock",
              blockId: "p2",
              before: paragraph("p2"),
              slot: { parentId: null, afterId: "p1" },
              gate: null,
            },
            { _tag: "restoreTitle", expectedHash: "h", emoji: null, title: "T" },
          ],
        },
        { _tag: "gateContent", blockIds: ["p1"], ranges: [], gate: "member:m1" },
        { _tag: "absorbStory", fromStoryId: "story2", gate: "agentChat:c1" },
        { _tag: "absorbStory", fromStoryId: "story3", gate: null },
        { _tag: "initStory", emoji: null, title: "T", regions: { now: [], history: [] } },
      ],
    });

    expect(Either.isRight(result)).toBe(true);
  });

  it("takes an absorb with no gate but never one that leaves the gate out", () => {
    const absorb = (op: Record<string, unknown>) =>
      decodeRequest({ origin: ORIGIN, durability: "persisted", ops: [op] });
    const ungated = { _tag: "absorbStory", fromStoryId: "story2", gate: null };
    const { gate: _, ...withoutGate } = ungated;

    expect(Either.isRight(absorb(ungated))).toBe(true);
    expect(Either.isLeft(absorb(withoutGate))).toBe(true);
  });

  it("requires every nullable origin field and rejects bad gates and stream ids", () => {
    const { passGate: _, ...withoutPassGate } = ORIGIN;
    const op = { _tag: "cancelStream", streamId: "st1" };

    expect(
      Either.isLeft(decodeRequest({ origin: withoutPassGate, durability: "applied", ops: [op] })),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeRequest({
          origin: { ...ORIGIN, passGate: "pair:bob:alice" },
          durability: "applied",
          ops: [op],
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeRequest({
          origin: ORIGIN,
          durability: "applied",
          ops: [{ _tag: "cancelStream", streamId: "bad id" }],
        }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decodeRequest({ origin: ORIGIN, durability: "applied", ops: [] }))).toBe(
      true,
    );
  });

  it("decodes a purge write and refuses refs it cannot match", () => {
    const purge = (refs: ReadonlyArray<unknown>) =>
      decodeRequest({
        origin: { ...ORIGIN, kind: "purge", passGate: null },
        durability: "persisted",
        ops: [{ _tag: "purgeEvidence", refs, machineBlockIds: ["p1"], deletableBlockIds: [] }],
      });

    expect(
      Either.isRight(
        purge([
          { kind: "chatMessage", id: "m1" },
          { kind: "call", id: "call1" },
          { kind: "decision", id: "d1" },
        ]),
      ),
    ).toBe(true);
    expect(Either.isLeft(purge([]))).toBe(true);
    expect(Either.isLeft(purge([{ kind: "reply", id: "m1" }]))).toBe(true);
    expect(Either.isLeft(purge([{ kind: "chatMessage", id: "" }]))).toBe(true);
  });
});

describe("StoryReadResultSchema", () => {
  const decode = Schema.decodeUnknownEither(StoryReadResultSchema);
  const readResult = (region: string) => ({
    doc: { type: "doc" },
    coreSeq: 3,
    blocks: [{ blockId: "p1", hash: "h", gate: null, origin: null, region }],
  });

  it("tags every block with one of the five regions", () => {
    expect(Either.isRight(decode(readResult("live")))).toBe(true);
    expect(Either.isLeft(decode(readResult("free")))).toBe(true);
  });
});

describe("StoryOpResultSchema", () => {
  it("only accepts the closed rejection reasons", () => {
    const decode = Schema.decodeUnknownEither(StoryOpResultSchema);

    expect(Either.isRight(decode({ _tag: "rejected", opIndex: 0, reason: "undoConflict" }))).toBe(
      true,
    );
    expect(Either.isLeft(decode({ _tag: "rejected", opIndex: 0, reason: "nope" }))).toBe(true);
  });
});

describe("StoryHumanEditSessionSchema", () => {
  const decode = Schema.decodeUnknownEither(StoryHumanEditSessionSchema);

  it("decodes an edit session, with or without a region for its block", () => {
    expect(Either.isRight(decode(SESSION))).toBe(true);
    expect(Either.isRight(decode({ ...SESSION, region: null }))).toBe(true);
  });

  it("rejects sessions without members, with unknown attribution or ending before they start", () => {
    expect(Either.isLeft(decode({ ...SESSION, memberIds: [] }))).toBe(true);
    expect(Either.isLeft(decode({ ...SESSION, attribution: "guess" }))).toBe(true);
    expect(Either.isLeft(decode({ ...SESSION, endedAt: 500 }))).toBe(true);
  });

  it("rejects a session without a region or with an unknown one", () => {
    const { region: _region, ...unplaced } = SESSION;

    expect(Either.isLeft(decode(unplaced))).toBe(true);
    expect(Either.isLeft(decode({ ...SESSION, region: "sidebar" }))).toBe(true);
  });
});
