import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportClassifyReplyChainsPayload = Schema.Struct({ importId: Schema.String });

export const ChatImportClassifyReplyChainsDefinition = defineJob({
  id: "chat-import-classify-reply-chains",
  payload: ChatImportClassifyReplyChainsPayload,
  concurrency: 2,
});
