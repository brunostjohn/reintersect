import { Array, Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  applyReplyPriors,
  INLINE_REPLY_NEW_OVERRIDE,
  inBatchPosition,
  resolveInBatchChains,
} from "./linkChains.ts";
import { LinkOutputSchema } from "./placementTasks.ts";

const result = (messageId: string, scores: Record<string, number>) => ({
  messageId,
  scores: Array.map(Object.entries(scores), ([candidate, score]) => ({ candidate, score })),
});

const conversations = (output: Parameters<typeof resolveInBatchChains>[0]) =>
  Array.map(resolveInBatchChains(output), ({ conversation }) => Option.getOrNull(conversation));

describe("resolveInBatchChains", () => {
  it("follows new:<j> chains to the conversation the earliest target resolved to", () => {
    const output = {
      results: [
        result("m1", { new: 0.7, c1: 0.2, smalltalk: 0.1 }),
        result("m2", { "new:0": 0.8, new: 0.1, c1: 0.1 }),
        result("m3", { "new:1": 0.6, "new:0": 0.3, c1: 0.1 }),
      ],
    };

    expect(conversations(output)).toEqual(["new:0", "new:0", "new:0"]);
    expect(Array.map(resolveInBatchChains(output), ({ inBatchRef }) => inBatchRef)).toEqual([
      Option.none(),
      Option.some("new:0"),
      Option.some("new:1"),
    ]);
  });

  it("lets a chain inherit an existing card or small talk", () => {
    expect(
      conversations({
        results: [
          result("m1", { c4: 0.9, new: 0.1 }),
          result("m2", { smalltalk: 0.95 }),
          result("m3", { "new:0": 0.7, c4: 0.3 }),
          result("m4", { "new:1": 0.8, smalltalk: 0.2 }),
        ],
      }),
    ).toEqual(["c4", "smalltalk", "c4", "smalltalk"]);
  });

  it("starts a separate conversation for each plain NEW choice", () => {
    expect(
      conversations({
        results: [result("m1", { new: 0.9 }), result("m2", { new: 0.6, "new:0": 0.4 })],
      }),
    ).toEqual(["new:0", "new:1"]);
  });

  it("ignores references to the same or later targets", () => {
    const resolved = resolveInBatchChains({
      results: [
        result("m1", { "new:0": 0.9, "new:1": 0.8, c2: 0.1 }),
        result("m2", { "new:1": 0.99, "new:0": 0.5 }),
      ],
    });

    expect(Array.map(resolved, ({ conversation }) => conversation)).toEqual([
      Option.some("c2"),
      Option.some("c2"),
    ]);
    expect(Array.map(resolved, ({ score }) => score)).toEqual([0.1, 0.5]);
  });

  it("leaves a target without scores unresolved", () => {
    expect(conversations({ results: [result("m1", {})] })).toEqual([null]);
  });

  it("reads only numeric in-batch keys", () => {
    expect(inBatchPosition("new:3")).toEqual(Option.some(3));
    expect(inBatchPosition("new")).toEqual(Option.none());
    expect(inBatchPosition("new:x1")).toEqual(Option.none());
    expect(inBatchPosition("c3")).toEqual(Option.none());
  });

  it("decodes the batch-shaped LINK response", () => {
    const decoded = Schema.decodeUnknownEither(LinkOutputSchema)({
      results: [result("m1", { c1: 0.6, "new:0": 0.3, smalltalk: 0.1 })],
    });

    expect(Either.isRight(decoded)).toBe(true);
  });
});

describe("applyReplyPriors", () => {
  const output = {
    results: [
      result("m1", { c1: 0.7, new: 0.2, smalltalk: 0.1 }),
      result("m2", { c2: 0.6, new: 0.3, smalltalk: 0.1 }),
      result("m3", { c2: 0.05, new: 0.9, smalltalk: 0.05 }),
    ],
  };
  const priors = new Map([
    ["m2", { conversation: "new:0", confidence: 0.95 }],
    ["m3", { conversation: "c1", confidence: 0.95 }],
  ]);

  it("keeps the parent's conversation unless NEW clears the override threshold", () => {
    const adjusted = applyReplyPriors({ output, priors });

    expect(conversations(adjusted)).toEqual(["c1", "c1", "new:2"]);
    expect(INLINE_REPLY_NEW_OVERRIDE).toBe(0.85);
  });

  it("never lets a prior move to another existing conversation", () => {
    const adjusted = applyReplyPriors({ output, priors, threshold: 0.95 });

    expect(conversations(adjusted)).toEqual(["c1", "c1", "c1"]);
  });
});
