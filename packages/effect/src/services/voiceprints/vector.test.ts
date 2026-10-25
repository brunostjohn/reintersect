import { describe, expect, it } from "@effect/vitest";
import { EMBEDDING_DIMS } from "@reintersect/voice";
import { Either, Schema } from "effect";
import { EmbeddingTextSchema, vectorLiteral } from "./vector";

const embedding = Array.from({ length: EMBEDDING_DIMS }, (_, index) => (index % 7) / 10 - 0.3);

describe("vector text", () => {
  it("round-trips an embedding through the pgvector text form", () => {
    const decoded = Schema.decodeUnknownSync(EmbeddingTextSchema)(vectorLiteral(embedding));

    expect(decoded).toStrictEqual(embedding);
  });

  it("reads pgvector's exponent notation", () => {
    const text = `[${["1e-05", ...Array.from({ length: EMBEDDING_DIMS - 1 }, () => "0")].join(",")}]`;

    expect(Schema.decodeUnknownSync(EmbeddingTextSchema)(text)[0]).toBe(0.000_01);
  });

  it("rejects a vector of the wrong length", () => {
    expect(Either.isLeft(Schema.decodeUnknownEither(EmbeddingTextSchema)("[0.1,0.2]"))).toBe(true);
  });
});
