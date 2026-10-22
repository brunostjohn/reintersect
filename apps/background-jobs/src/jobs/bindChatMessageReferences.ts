import { Effect } from "effect";
import { bindChatMessageReferences } from "#circleChat/references/bind";
import { BindChatMessageReferencesDefinition } from "#jobDefinitions/bindChatMessageReferences";
import { implementJob } from "#lib/jobs/index";

export const BindChatMessageReferences = implementJob(BindChatMessageReferencesDefinition, {
  run: Effect.fn("jobs.bindChatMessageReferences")(function* ({ messageId }) {
    yield* bindChatMessageReferences(messageId);
  }),
});
