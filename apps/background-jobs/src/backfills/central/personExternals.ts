import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverWorkspacesMissingExternals } from "./personExternalsDiscovery";
import { processWorkspacePersonExternals } from "./personExternalsProcessing";

export const PersonExternalsBackfill = defineBackfill({
  id: "person-externals",
  title: "People for guests and outside authors",
  description:
    "Link call guests to an outside Person by the email they gave, never to a member's, and link call counterpart contacts and outside chat authors by email, so one person's waits, promises and memories group together.",
  completion:
    "Every guest, counterpart contact and outside author with a known outside email has a Person.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingExternals,
  process: processWorkspacePersonExternals,
});
