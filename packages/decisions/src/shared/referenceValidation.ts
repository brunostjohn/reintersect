import { Effect, HashSet, Schema } from "effect";

export class DecisionReferenceError extends Schema.TaggedError<DecisionReferenceError>()(
  "DecisionReferenceError",
  {
    field: Schema.String,
    value: Schema.String,
  },
) {}

interface RequireReferenceOptions {
  references: HashSet.HashSet<string>;
  field: string;
  value: string;
}

export const requireDecisionReference = Effect.fn("decision.requireReference")(function* (
  options: RequireReferenceOptions,
) {
  if (!HashSet.has(options.references, options.value)) {
    return yield* new DecisionReferenceError({ field: options.field, value: options.value });
  }
});
