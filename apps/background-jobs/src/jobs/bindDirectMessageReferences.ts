import { Effect } from "effect";
import { bindDirectMessageReferences } from "#dmExtras/references";
import { BindDirectMessageReferencesDefinition } from "#jobDefinitions/bindDirectMessageReferences";
import { implementJob } from "#lib/jobs/index";

export const BindDirectMessageReferences = implementJob(BindDirectMessageReferencesDefinition, {
  run: Effect.fn("jobs.bindDirectMessageReferences")(function* ({ messageId }) {
    yield* bindDirectMessageReferences(messageId);
  }),
});
