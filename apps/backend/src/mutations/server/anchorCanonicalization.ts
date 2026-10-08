import type { QuoteSource, TextAnchor } from "@reintersect/tiptap/isomorphic";
import { canonicalizeTextAnchor } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Match } from "effect";

interface CanonicalizeAnchorOptions {
  readonly text: string;
  readonly anchor: TextAnchor;
  readonly kind: QuoteSource["kind"];
}

export const canonicalizeAnchor = Effect.fn("textAnchor.canonicalize")(function* ({
  text,
  anchor,
  kind,
}: CanonicalizeAnchorOptions) {
  const resolution = canonicalizeTextAnchor({ text, anchor });

  yield* Match.value(resolution).pipe(
    Match.tag("canonical", ({ drift, resolvedBy }) =>
      Effect.annotateCurrentSpan({
        "text_anchor.drift": drift,
        "text_anchor.source_kind": kind,
        "text_anchor.resolved_by": resolvedBy,
      }).pipe(
        Effect.andThen(
          Effect.logWarning("Text anchor drifted from the canonical projection", {
            drift,
            kind,
            resolvedBy,
          }).pipe(Effect.when(() => drift > 0 || resolvedBy === "nearest")),
        ),
      ),
    ),
    Match.orElse(({ _tag }) =>
      Effect.annotateCurrentSpan({
        "text_anchor.source_kind": kind,
        "text_anchor.resolved_by": _tag,
      }),
    ),
  );

  return resolution;
});

const missingAnchor = () =>
  new InvalidArgumentException({
    argumentName: "anchor",
    message: "The selected text no longer exists in this content",
  });

export const requireCanonicalAnchor = Effect.fn("textAnchor.requireCanonical")(function* (
  options: CanonicalizeAnchorOptions,
) {
  const resolution = yield* canonicalizeAnchor(options);

  return yield* Match.value(resolution).pipe(
    Match.tag("canonical", ({ anchor }) => Effect.succeed(anchor)),
    Match.orElse(() => Effect.fail(missingAnchor())),
  );
});
