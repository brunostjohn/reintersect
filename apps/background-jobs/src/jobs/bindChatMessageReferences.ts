import { Effect, Schema } from "effect";
import { bindChatMessageReferences } from "#circleChat/references/bind";
import { CHAT_MESSAGE_REFERENCES_JOB } from "#circleChat/references/job";
import { createJob } from "#lib/jobs/index";

export const BindChatMessageReferences = createJob({
  id: CHAT_MESSAGE_REFERENCES_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.bindChatMessageReferences")(function* ({ messageId }) {
    yield* bindChatMessageReferences(messageId);
  }),
});
