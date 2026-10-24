import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverOpenPromiseWorkspaces } from "./promiseVagueTextDiscovery";
import { dropVaguePromises } from "./promiseVagueTextProcessing";

export const PromiseVagueTextBackfill = defineBackfill({
  id: "promise-vague-text",
  title: "Vague promise text",
  description:
    'Read each open promise on its own, without its chat, the way every new extraction now is, and drop the ones whose person or thing only the chat could fill in, such as "Add the status" or "Email him".',
  completion: "No open promise in the workspace leans on its chat to say what it is about.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverOpenPromiseWorkspaces,
  process: dropVaguePromises,
});
