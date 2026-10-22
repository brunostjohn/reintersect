import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const VerifyAppDomainDefinition = defineJob({
  id: "verify-app-domain",
  payload: Schema.Struct({ domainId: Schema.String }),
});
