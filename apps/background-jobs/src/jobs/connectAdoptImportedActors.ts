import { adoptImportedActorsForChatPeer } from "#connect/chat/adopt";
import { ConnectAdoptImportedActorsDefinition } from "#jobDefinitions/connectAdoptImportedActors";
import { implementJob } from "#lib/jobs/index";

export const ConnectAdoptImportedActors = implementJob(ConnectAdoptImportedActorsDefinition, {
  run: adoptImportedActorsForChatPeer,
});
