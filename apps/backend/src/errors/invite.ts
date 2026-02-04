import { Schema } from "effect";

export class InviteError extends Schema.TaggedError<InviteError>("InviteError")("InviteError", {
  message: Schema.String,
}) {}
