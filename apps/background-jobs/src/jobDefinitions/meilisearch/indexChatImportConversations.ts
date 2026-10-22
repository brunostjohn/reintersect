import { Schema } from "effect";
import { PROMOTION_THREADS_PER_JOB } from "#chatImport/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const IndexChatImportConversationsDefinition = defineJob({
  id: "index-chat-import-conversations",
  payload: Schema.Struct({
    postIds: Schema.Array(Schema.String).pipe(Schema.maxItems(PROMOTION_THREADS_PER_JOB)),
  }),
  concurrency: 1,
});
