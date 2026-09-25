import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class CustomEmojiNameInvalidError extends Schema.TaggedError<CustomEmojiNameInvalidError>()(
  "CustomEmojiNameInvalidError",
  { message: Schema.String, reason: Schema.Literal("format", "reserved") },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class CustomEmojiNameTakenError extends Schema.TaggedError<CustomEmojiNameTakenError>()(
  "CustomEmojiNameTakenError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}
