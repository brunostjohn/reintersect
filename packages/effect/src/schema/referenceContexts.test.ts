import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ReferenceContextModelSkipSchema,
  ReferenceContextReasonSchema,
  ReferenceContextStatusSchema,
  ReferenceKindSchema,
  ReferenceProviderSlugSchema,
} from "./referenceContexts";

describe("ReferenceContextStatusSchema", () => {
  it("matches the Prisma ReferenceContextStatus members", () => {
    expect(ReferenceContextStatusSchema.literals).toStrictEqual([
      "pending",
      "ready",
      "skipped",
      "failed",
    ]);
  });
});

describe("ReferenceContextReasonSchema", () => {
  it("matches the Prisma ReferenceContextReason members in order", () => {
    expect(ReferenceContextReasonSchema.literals).toStrictEqual([
      "title_says_it",
      "thread_too_thin",
      "page_unrelated",
      "nothing_to_add",
      "record_gone",
      "no_content",
      "post_cap",
      "workspace_cap",
      "generation",
      "timeout",
      "invariant_sentences",
      "invariant_length",
      "invariant_title",
      "invariant_banned",
      "invariant_empty",
      "voice_taken",
    ]);
  });

  it("accepts every model skip as a reason", () => {
    const isReason = Schema.is(ReferenceContextReasonSchema);

    expect(ReferenceContextModelSkipSchema.literals.every(isReason)).toBe(true);
  });

  it("keeps system reasons out of the model skips", () => {
    const isModelSkip = Schema.is(ReferenceContextModelSkipSchema);

    expect(isModelSkip("post_cap")).toBe(false);
    expect(isModelSkip("invariant_empty")).toBe(false);
  });
});

describe("reference kinds and providers", () => {
  it("decodes known values and rejects unknown ones", () => {
    const decodeKind = Schema.decodeUnknownEither(ReferenceKindSchema);
    const decodeProvider = Schema.decodeUnknownEither(ReferenceProviderSlugSchema);

    expect(decodeKind("web_page")._tag).toBe("Right");
    expect(decodeKind("integration_item")._tag).toBe("Right");
    expect(decodeKind("message")._tag).toBe("Right");
    expect(decodeKind("workflow")._tag).toBe("Left");
    expect(decodeProvider("reintersect")._tag).toBe("Right");
    expect(decodeProvider("integration")._tag).toBe("Right");
    expect(decodeProvider("slack")._tag).toBe("Left");
  });

  it("round-trips the native chat message kind without treating replies as reference kinds", () => {
    const message = Schema.decodeUnknownSync(ReferenceKindSchema)("message");

    expect(Schema.encodeSync(ReferenceKindSchema)(message)).toBe("message");
    expect(Schema.is(ReferenceKindSchema)("reply")).toBe(false);
  });
});
