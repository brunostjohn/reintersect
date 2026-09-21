import { Schema } from "effect";

export const ExternalReferenceDisplayFields = {
  identifier: Schema.String,
  url: Schema.String,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
};
