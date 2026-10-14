import { Schema } from "effect";
import { discoverWorkspacesWithStaleLatestShares } from "./circleLinkLatestSharesDiscovery";
import { processWorkspaceLatestShares } from "./circleLinkLatestSharesProcessing";
import { defineBackfill } from "./definition";

export const CircleLinkLatestSharesBackfill = defineBackfill({
  id: "circle-link-latest-shares",
  title: "One row per link",
  description:
    "Mark the newest share of every link in each circle, so a circle's Links list shows each link once.",
  completion: "Every circle's newest share of each link is marked, and no other share is.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesWithStaleLatestShares,
  process: processWorkspaceLatestShares,
});
