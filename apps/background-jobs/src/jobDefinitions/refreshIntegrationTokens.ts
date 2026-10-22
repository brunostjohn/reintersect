import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RefreshIntegrationTokensDefinition = defineJob({
  id: "refresh-integration-tokens",
  payload: Schema.Struct({}),
});
