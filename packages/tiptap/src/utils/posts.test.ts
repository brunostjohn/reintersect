import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { slugifyPostTitle, slugifyPostTitleLegacy } from "./posts";

const title = (text: string): JSONContent => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

describe("slugifyPostTitle", () => {
  it.effect("slugs from entity-decoded plain text", () =>
    Effect.gen(function* () {
      expect(yield* slugifyPostTitle(title("A & B"))).toBe("a-and-b");
    }),
  );

  it.effect("legacy variant keeps the pre-decoding derivation", () =>
    Effect.gen(function* () {
      expect(yield* slugifyPostTitleLegacy(title("A & B"))).toBe("a-andamp-b");
    }),
  );
});
