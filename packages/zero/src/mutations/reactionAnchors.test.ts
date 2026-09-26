import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createTextAnchor, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { Chunk, Effect, Ref } from "effect";
import { remapReactionAnchors } from "#mutations/reactionAnchors";

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...paragraphs: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: paragraphs.map(paragraph),
});

const OLD_CONTENT = doc("The important claim! Yes.");
const OLD_TEXT = projectAnchorText(OLD_CONTENT);
const EXACT = "important claim";
const ANCHOR_START = OLD_TEXT.indexOf(EXACT);
const ANCHOR = createTextAnchor({
  text: OLD_TEXT,
  start: ANCHOR_START,
  end: ANCHOR_START + EXACT.length,
});

interface RemapWithOptions {
  readonly newContent: JSONContent;
  readonly anchor: ReadonlyJSONValue;
}

const remapWith = Effect.fn("reactionAnchors.test.remapWith")(function* ({
  newContent,
  anchor,
}: RemapWithOptions) {
  const updates = yield* Ref.make(Chunk.empty<{ id: string; anchor: ReadonlyJSONValue }>());

  yield* remapReactionAnchors({
    oldContent: OLD_CONTENT,
    newContent,
    reactions: [
      { id: "anchored", anchor },
      { id: "plain", anchor: null },
    ],
    update: (row) => Ref.update(updates, Chunk.append(row)),
  });

  return Chunk.toReadonlyArray(yield* Ref.get(updates));
});

describe("remapReactionAnchors", () => {
  it.effect("does nothing when the projected text is unchanged", () =>
    Effect.gen(function* () {
      const updates = yield* remapWith({
        newContent: doc("The important claim! Yes."),
        anchor: ANCHOR,
      });

      expect(updates).toStrictEqual([]);
    }),
  );

  it.effect("shifts the anchor when text is prepended", () =>
    Effect.gen(function* () {
      const newContent = doc("A new opening line.", "The important claim! Yes.");
      const updates = yield* remapWith({ newContent, anchor: ANCHOR });
      const newText = projectAnchorText(newContent);

      expect(updates).toHaveLength(1);
      expect(updates[0]?.id).toBe("anchored");
      expect(updates[0]?.anchor).toStrictEqual(
        createTextAnchor({
          text: newText,
          start: newText.indexOf(EXACT),
          end: newText.indexOf(EXACT) + EXACT.length,
        }),
      );
      expect(newText.indexOf(EXACT)).toBeGreaterThan(ANCHOR.start);
    }),
  );

  it.effect("keeps the anchor when the span is deleted", () =>
    Effect.gen(function* () {
      const updates = yield* remapWith({ newContent: doc("The ! Yes."), anchor: ANCHOR });

      expect(updates).toStrictEqual([]);
    }),
  );

  it.effect("skips anchors that do not decode", () =>
    Effect.gen(function* () {
      const newContent = doc("A new opening line.", "The important claim! Yes.");
      const updates = yield* remapWith({ newContent, anchor: { exact: "", start: -1 } });

      expect(updates).toStrictEqual([]);
    }),
  );
});
