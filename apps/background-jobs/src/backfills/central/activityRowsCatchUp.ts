import { Schema } from "effect";
import { discoverWorkspacesWithStaleActivityRows } from "./activityRowsCatchUpDiscovery";
import { processActivityRowsCatchUp } from "./activityRowsCatchUpProcessing";
import { defineBackfill } from "./definition";

export const ActivityRowsCatchUpBackfill = defineBackfill({
  id: "activity-rows-catch-up",
  title: "Activity rows catch-up",
  description:
    "Re-derive read, delete and request state for Activity rows a pre-cutover writer touched after the row migration ran, and write their legacy columns back from that state.",
  completion: "Every Activity row last written by the cutoff matches its reducer projection.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesWithStaleActivityRows,
  process: processActivityRowsCatchUp,
});
