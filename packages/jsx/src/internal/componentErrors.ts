import { Schema } from "effect";
import { ReintersectDocumentErrorPathSchema } from "#internal/errorFields";

/** A function component threw, rejected, failed, returned an unsupported Effect, or nested too deeply. */
export class ReintersectDocumentComponentError extends Schema.TaggedError<ReintersectDocumentComponentError>()(
  "ReintersectDocumentComponentError",
  {
    cause: Schema.optional(Schema.Defect),
    component: Schema.String,
    message: Schema.String,
    path: ReintersectDocumentErrorPathSchema,
    reason: Schema.Literal("depth-exceeded", "effect-unsupported", "failed", "rejected", "threw"),
  },
) {}
