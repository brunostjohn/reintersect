import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RemoveAppInstallObjectsFromMeilisearchDefinition = defineJob({
  id: "remove-app-install-objects-from-meilisearch",
  payload: Schema.Struct({ installIds: Schema.NonEmptyArray(Schema.String) }),
});
