import { ConnectChatProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { adoptImportedActorsForChatPeer } from "#connect/chat/adopt";
import { createJob } from "#lib/jobs/index";

export const ConnectAdoptImportedActors = createJob({
  id: "connect-adopt-imported-actors",
  payload: Schema.Struct({
    peerId: Schema.String,
    provider: ConnectChatProviderSchema,
    sourceWorkspaceId: Schema.String,
  }),
  run: adoptImportedActorsForChatPeer,
});
