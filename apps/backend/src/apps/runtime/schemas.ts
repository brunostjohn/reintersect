import { Schema } from "effect";

export const StoredManifestEgressSchema = Schema.Struct({
  egressHosts: Schema.Array(Schema.String),
});
