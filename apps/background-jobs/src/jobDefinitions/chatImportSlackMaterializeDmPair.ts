import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportSlackMaterializeDmPairDefinition = defineJob({
  id: "chat-import-materialize-dm-pair",
  payload: Schema.Struct({
    importId: Schema.String,
    fromSourceUserId: Schema.String,
    toSourceUserId: Schema.String,
  }),
  concurrency: 2,
});
