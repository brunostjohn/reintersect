import { Schema } from "effect";

export const HexclaveExternalTokenResponseSchema = Schema.Struct({
  access_token: Schema.Redacted(Schema.String),
  session_id: Schema.String,
  user_id: Schema.String,
  is_new_user: Schema.Boolean,
});

export const hexclaveQueryResponseSchema = <A, I>(row: Schema.Schema<A, I>) =>
  Schema.Struct({
    result: Schema.Array(Schema.NullOr(row)),
    query_id: Schema.String,
  });
