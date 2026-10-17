import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverCirclesMissingPostCounts } from "./postCountsDiscovery";
import { processCirclePostCounts } from "./postCountsProcessing";

export const PostCountsBackfill = defineBackfill({
  id: "post-counts",
  title: "Conversation counters",
  description:
    "Copy each conversation's reply and event counters into its own counts row, so the legacy columns on the conversation can be dropped.",
  completion: "Every conversation in the circle created by the cutoff has a counts row.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverCirclesMissingPostCounts,
  process: processCirclePostCounts,
});
