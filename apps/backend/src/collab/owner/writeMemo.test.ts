import type { StoryOpResult } from "@reintersect/story-doc";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Array, Deferred, Effect, HashMap, Option } from "effect";
import { appendWriteMemo, decodeWriteMemo, seededWriteIndex } from "./writeMemo";
import { STORY_WRITE_IDEMPOTENCY_CAPACITY } from "./writes";

const INSERTED: StoryOpResult = {
  _tag: "applied",
  opIndex: 0,
  blockIds: ["p2"],
  before: [],
  after: [paragraph("p2", text("Agent note"))],
  inverse: [],
};

const REFUSED: StoryOpResult = { _tag: "rejected", opIndex: 1, reason: "blockChanged" };

const memoOf = (writeId: string, coreSeq: number) => ({
  writeId,
  coreSeq,
  results: [{ _tag: "applied" as const, opIndex: 0, blockIds: ["p2"] }],
});

describe("story write memo", () => {
  it("keeps ids and block ids, never the content an op wrote", () => {
    const memo = appendWriteMemo({
      stored: [],
      writes: [{ writeId: "w1", results: [INSERTED, REFUSED] }],
      coreSeq: 4,
    });

    expect(memo).toEqual([
      {
        writeId: "w1",
        coreSeq: 4,
        results: [
          { _tag: "applied", opIndex: 0, blockIds: ["p2"] },
          { _tag: "rejected", opIndex: 1, reason: "blockChanged" },
        ],
      },
    ]);
    expect(JSON.stringify(memo)).not.toContain("Agent note");
  });

  it("keeps only the newest writes and moves a re-recorded id to the end", () => {
    const stored = Array.makeBy(STORY_WRITE_IDEMPOTENCY_CAPACITY, (index) =>
      memoOf(`w${index}`, 1),
    );
    const memo = appendWriteMemo({
      stored,
      writes: [
        { writeId: "w5", results: [INSERTED] },
        { writeId: "fresh", results: [INSERTED] },
      ],
      coreSeq: 2,
    });

    expect(memo).toHaveLength(STORY_WRITE_IDEMPOTENCY_CAPACITY);
    expect(Array.map(memo, ({ writeId }) => writeId).slice(-2)).toEqual(["w5", "fresh"]);
    expect(Array.filter(memo, ({ writeId }) => writeId === "w5")).toHaveLength(1);
    expect(Option.map(Array.head(memo), ({ writeId }) => writeId)).toEqual(Option.some("w1"));
  });

  it("drops stored entries it can't read and keeps the rest", () => {
    expect(decodeWriteMemo([memoOf("w1", 3), { writeId: 7 }, "noise"])).toEqual([memoOf("w1", 3)]);
    expect(decodeWriteMemo({ not: "a list" })).toEqual([]);
  });

  it.effect("answers a remembered write with its original block ids at once", () =>
    Effect.gen(function* () {
      const index = yield* seededWriteIndex([memoOf("w1", 3)]);
      const ticket = Option.getOrThrow(HashMap.get(index.tickets, "w1"));

      const applied = yield* Deferred.await(ticket.applied);
      const persisted = yield* Deferred.await(ticket.persisted);

      expect(applied).toEqual({
        coreSeq: 3,
        results: [
          { _tag: "applied", opIndex: 0, blockIds: ["p2"], before: [], after: [], inverse: [] },
        ],
      });
      expect(persisted).toEqual(applied);
      expect(index.order).toEqual(["w1"]);
    }),
  );
});
