import { HttpApiSchema } from "@effect/platform";
import { Equal, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  makeReintersectApiErrorPath,
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiDocumentError,
  ReintersectApiError,
  ReintersectApiRepliesCreateError,
  ReintersectApiRepliesUpdateError,
} from "./errors";

const error = new ReintersectApiCircleMentionUnavailableError({
  message: "The referenced circle is unavailable.",
  path: makeReintersectApiErrorPath(["content", "children", 0, "attrs", "slug"]),
  slug: "all-hands",
});

describe("ReintersectApiCircleMentionUnavailableError", () => {
  it("round-trips a safe semantic payload with a 422 status", () => {
    const encoded = Schema.encodeSync(ReintersectApiCircleMentionUnavailableError)(error);
    const decoded = Schema.decodeUnknownSync(ReintersectApiCircleMentionUnavailableError)(encoded);

    expect(encoded).toEqual({
      _tag: "ReintersectApiCircleMentionUnavailableError",
      message: "The referenced circle is unavailable.",
      path: ["content", "children", 0, "attrs", "slug"],
      slug: "all-hands",
    });
    expect(Equal.equals(decoded, error)).toBe(true);
    expect(HttpApiSchema.getStatusError(ReintersectApiCircleMentionUnavailableError)).toBe(422);
  });

  it("belongs to document, reply mutation, and total error unions", () => {
    expect(Schema.is(ReintersectApiDocumentError)(error)).toBe(true);
    expect(Schema.is(ReintersectApiRepliesCreateError)(error)).toBe(true);
    expect(Schema.is(ReintersectApiRepliesUpdateError)(error)).toBe(true);
    expect(Schema.is(ReintersectApiError)(error)).toBe(true);
  });
});
