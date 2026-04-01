import { Schema } from "effect";

export const HighCommentersSchema = Schema.Array(
  Schema.Struct({
    authorId: Schema.String,
    image: Schema.optional(Schema.String),
    firstName: Schema.String,
    lastName: Schema.String,
    count: Schema.Number,
  }),
);
