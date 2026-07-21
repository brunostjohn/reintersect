import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ReintersectCreateReplyPayloadSchema, ReintersectListUrlParamsSchema } from "./requests";

const content = { type: "doc", content: [{ type: "paragraph" }] };

describe("Reintersect request schemas", () => {
  it("decodes raw reply documents and optional parents", () => {
    expect(
      Schema.decodeUnknownSync(ReintersectCreateReplyPayloadSchema)({
        content,
        parentReplyId: "reply-id",
      }),
    ).toEqual({ content, parentReplyId: "reply-id" });
  });

  it("bounds pagination and rejects excess request fields", () => {
    expect(Schema.decodeUnknownSync(ReintersectListUrlParamsSchema)({ limit: "50" })).toEqual({
      limit: 50,
    });
    expect(() =>
      Schema.decodeUnknownSync(ReintersectListUrlParamsSchema)({ limit: "101" }),
    ).toThrow();
    expect(() =>
      Schema.decodeUnknownSync(ReintersectCreateReplyPayloadSchema)({ content, extra: true }),
    ).toThrow();
  });
});
