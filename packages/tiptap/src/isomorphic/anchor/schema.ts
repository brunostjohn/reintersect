import { Schema } from "effect";

export const TEXT_ANCHOR_EXACT_MAX_LENGTH = 2000;
export const TEXT_ANCHOR_CONTEXT_LENGTH = 32;

export const TextAnchorSchema = Schema.Struct({
  exact: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(TEXT_ANCHOR_EXACT_MAX_LENGTH)),
  prefix: Schema.String.pipe(Schema.maxLength(TEXT_ANCHOR_CONTEXT_LENGTH)),
  suffix: Schema.String.pipe(Schema.maxLength(TEXT_ANCHOR_CONTEXT_LENGTH)),
  start: Schema.Int.pipe(Schema.nonNegative()),
});

export type TextAnchor = typeof TextAnchorSchema.Type;

export const decodeTextAnchor = Schema.decodeUnknownEither(TextAnchorSchema, { errors: "all" });

export const textAnchorEquivalence = Schema.equivalence(TextAnchorSchema);
