import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportSuggestMemberMatchesDefinition = defineJob({
  id: "chat-import-suggest-member-matches",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
});
