import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { inspectMentionOccurrence } from "./documentMentionOccurrences";

const occurrence = (attrs: Readonly<Record<string, unknown>>) => ({
  node: { attrs, type: "mention" },
  path: ["content", 0] as const,
});

describe("public document mention occurrences", () => {
  it.effect("accepts exact circle slugs without normalization", () =>
    Effect.gen(function* () {
      expect(
        yield* inspectMentionOccurrence(occurrence({ itemType: "circle", slug: "All_Hands-2" })),
      ).toEqual({
        path: ["content", 0],
        reference: "slug",
        slug: "All_Hands-2",
        type: "circle",
      });
    }),
  );

  it.effect("normalizes the legacy post mention type", () =>
    Effect.gen(function* () {
      expect(
        yield* inspectMentionOccurrence(occurrence({ id: "post-id", itemType: "post" })),
      ).toEqual({
        id: "post-id",
        path: ["content", 0],
        reference: "id",
        type: "conversation",
      });
    }),
  );

  it.effect("validates mention type before its reference", () =>
    Effect.gen(function* () {
      const error = yield* inspectMentionOccurrence(
        occurrence({ itemType: "unknown", slug: "invalid slug" }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectApiInvalidDocumentError",
        path: ["content", 0, "attrs", "itemType"],
        reason: "invalid-attributes",
      });
    }),
  );

  it.effect("rejects missing, conflicting, malformed, and non-circle slug references", () =>
    Effect.gen(function* () {
      const errors = yield* Effect.forEach(
        [
          { itemType: "circle" },
          { id: "circle-id", itemType: "circle", slug: "circle-slug" },
          { itemType: "circle", slug: "invalid slug" },
          { itemType: "person", slug: "person-slug" },
          { itemType: "conversation", slug: "conversation-slug" },
        ],
        (attrs) => inspectMentionOccurrence(occurrence(attrs)).pipe(Effect.flip),
      );

      expect(errors).toEqual([
        expect.objectContaining({ path: ["content", 0, "attrs"] }),
        expect.objectContaining({ path: ["content", 0, "attrs"] }),
        expect.objectContaining({ path: ["content", 0, "attrs", "slug"] }),
        expect.objectContaining({ path: ["content", 0, "attrs", "slug"] }),
        expect.objectContaining({ path: ["content", 0, "attrs", "slug"] }),
      ]);
      expect(
        Array.every(errors, (error) => error._tag === "ReintersectApiInvalidDocumentError"),
      ).toBe(true);
    }),
  );
});
