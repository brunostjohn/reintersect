import { Schema } from "effect";

export class DecisionExtractionShapeError extends Schema.TaggedError<DecisionExtractionShapeError>()(
  "DecisionExtractionShapeError",
  {
    field: Schema.String,
    reason: Schema.String,
  },
) {}

export class DecisionExtractionValidationError extends Schema.TaggedError<DecisionExtractionValidationError>()(
  "DecisionExtractionValidationError",
  { issues: Schema.Array(Schema.String).pipe(Schema.minItems(1)) },
) {}
