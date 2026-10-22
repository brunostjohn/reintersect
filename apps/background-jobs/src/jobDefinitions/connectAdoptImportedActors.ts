import { ConnectChatProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectAdoptImportedActorsDefinition = defineJob({
  id: "connect-adopt-imported-actors",
  payload: Schema.Struct({
    peerId: Schema.String,
    provider: ConnectChatProviderSchema,
    sourceWorkspaceId: Schema.String,
  }),
});
