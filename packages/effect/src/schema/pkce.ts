import { Schema } from "effect";

export const PKCESchema = Schema.Struct({
  verifier: Schema.String,
  challenge: Schema.String,
});

export type PKCE = Schema.Schema.Type<typeof PKCESchema>;
