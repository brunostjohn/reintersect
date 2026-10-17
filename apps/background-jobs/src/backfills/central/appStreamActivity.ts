import { Schema } from "effect";
import { discoverWorkspacesMissingAppStreamActivity } from "./appStreamActivityDiscovery";
import { processWorkspaceAppStreamActivity } from "./appStreamActivityProcessing";
import { defineBackfill } from "./definition";

export const AppStreamActivityBackfill = defineBackfill({
  id: "app-stream-activity",
  title: "App stream activity",
  description:
    "Copy each app stream's last event time and event count into its own activity row, so the legacy columns on the stream can be dropped.",
  completion: "Every app stream created by the cutoff has an activity row.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingAppStreamActivity,
  process: processWorkspaceAppStreamActivity,
});
