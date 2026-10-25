import { describe, expect, it } from "@effect/vitest";
import { Either, JSONSchema, Schema } from "effect";
import { MEMO_SUMMARY_LIMITS, VoiceMemoSummarySchema } from "./schema.ts";

const VALID = {
  version: 1,
  headline: "Pricing floor for Acme",
  gist: "Bruno set the floor at forty a seat. Sam agreed to take it to Acme.",
  topics: [
    { title: "Acme pricing floor", summary: "The floor is forty a seat.", segmentSeqs: [0, 1] },
  ],
  items: [
    {
      kind: "agreement",
      text: "Hold the Acme floor at forty a seat",
      speaker: 1,
      owner: null,
      addressee: null,
      segmentSeq: 1,
    },
    {
      kind: "ask",
      text: "Send the signed order form",
      speaker: 0,
      owner: null,
      addressee: 1,
      segmentSeq: 2,
    },
  ],
};

const decode = Schema.decodeUnknownEither(VoiceMemoSummarySchema);

describe("VoiceMemoSummarySchema", () => {
  it("decodes a version 1 summary", () => {
    expect(Either.getOrThrow(decode(VALID))).toEqual(VALID);
  });

  it("describes every field for structured output without patterns or dashes", () => {
    const jsonSchema = JSON.stringify(JSONSchema.make(VoiceMemoSummarySchema));

    expect(jsonSchema).toContain("A speaker index from <speakers>, or null.");
    expect(jsonSchema).not.toContain('"pattern"');
    expect(jsonSchema).not.toMatch(/[–—]/);
  });

  it("accepts a summary with no topics and no items", () => {
    expect(Either.isRight(decode({ ...VALID, topics: [], items: [] }))).toBe(true);
  });

  it("rejects any other version", () => {
    expect(Either.isLeft(decode({ ...VALID, version: 2 }))).toBe(true);
  });

  it("rejects a headline over the limit or an empty gist", () => {
    const headline = "x".repeat(MEMO_SUMMARY_LIMITS.headline + 1);

    expect(Either.isLeft(decode({ ...VALID, headline }))).toBe(true);
    expect(Either.isLeft(decode({ ...VALID, gist: "" }))).toBe(true);
  });

  it("rejects more than four topics", () => {
    const topics = Array.from({ length: MEMO_SUMMARY_LIMITS.topics + 1 }, () => VALID.topics[0]);

    expect(Either.isLeft(decode({ ...VALID, topics }))).toBe(true);
  });

  it("rejects an unknown item kind and a non integer segment seq", () => {
    const [item] = VALID.items;

    expect(Either.isLeft(decode({ ...VALID, items: [{ ...item, kind: "decision" }] }))).toBe(true);
    expect(Either.isLeft(decode({ ...VALID, items: [{ ...item, segmentSeq: 1.5 }] }))).toBe(true);
  });

  it("requires speaker, owner and addressee to be present, as an index or null", () => {
    const { addressee: _, ...withoutAddressee } = VALID.items[1];

    expect(Either.isLeft(decode({ ...VALID, items: [withoutAddressee] }))).toBe(true);
    expect(Either.isLeft(decode({ ...VALID, items: [{ ...VALID.items[1], owner: "Sam" }] }))).toBe(
      true,
    );
  });
});
