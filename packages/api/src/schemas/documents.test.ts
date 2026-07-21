import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ReintersectDocumentSchema } from "./documents";

const document = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
};

describe("ReintersectDocumentSchema", () => {
  it("round-trips the stored JSON document unchanged", () => {
    const decoded = Schema.decodeUnknownSync(ReintersectDocumentSchema)(document);

    expect(decoded).toEqual(document);
    expect(Schema.encodeSync(ReintersectDocumentSchema)(decoded)).toEqual(document);
  });

  it("accepts verbatim Unicode emoji for backend normalization", () => {
    const submission = {
      content: [{ content: [{ text: "Hello 😂 ❤️", type: "text" }], type: "paragraph" }],
      type: "doc",
    };

    expect(Schema.decodeUnknownSync(ReintersectDocumentSchema)(submission)).toEqual(submission);
  });

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    undefined,
    () => undefined,
  ])("rejects a non-JSON value", (value) => {
    expect(() =>
      Schema.decodeUnknownSync(ReintersectDocumentSchema)({ ...document, value }),
    ).toThrow();
  });
});
