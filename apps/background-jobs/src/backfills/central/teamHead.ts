import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverWorkspacesMissingTeamHeads } from "./teamHeadDiscovery";
import { processWorkspaceTeamHeads } from "./teamHeadProcessing";

export const TeamHeadBackfill = defineBackfill({
  id: "team-head",
  title: "Team heads",
  description:
    "Copy each circle's latest activity, latest chat entry and post and event counters into its own head row, so the legacy columns on the circle can be dropped.",
  completion: "Every circle created by the cutoff has a head row.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingTeamHeads,
  process: processWorkspaceTeamHeads,
});
