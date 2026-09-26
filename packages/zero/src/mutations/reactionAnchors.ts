import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import {
  decodeTextAnchor,
  projectAnchorText,
  remapTextAnchor,
  type TextAnchor,
  textAnchorEquivalence,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, Option, pipe } from "effect";

interface AnchoredReaction {
  readonly id: string;
  readonly anchor: ReadonlyJSONValue | null | undefined;
}

interface RemappedReactionAnchor {
  readonly id: string;
  readonly anchor: TextAnchor;
}

interface RemapReactionAnchorsOptions {
  readonly oldContent: JSONContent;
  readonly newContent: JSONContent;
  readonly reactions: ReadonlyArray<AnchoredReaction>;
  readonly update: (row: RemappedReactionAnchor) => Effect.Effect<void>;
}

export const remapReactionAnchors = Effect.fn("reactionAnchors.remap.client")(function* ({
  oldContent,
  newContent,
  reactions,
  update,
}: RemapReactionAnchorsOptions) {
  const oldText = projectAnchorText(oldContent);
  const newText = projectAnchorText(newContent);

  if (oldText === newText) return;

  const remapped = pipe(
    reactions,
    Array.filterMap(({ id, anchor }) =>
      pipe(
        decodeTextAnchor(anchor),
        Either.getRight,
        Option.map((original) => ({
          id,
          original,
          anchor: remapTextAnchor({ oldText, newText, anchor: original }),
        })),
      ),
    ),
    Array.filter(({ original, anchor }) => !textAnchorEquivalence(original, anchor)),
  );

  yield* Effect.forEach(remapped, ({ id, anchor }) => update({ id, anchor }), { discard: true });
});
