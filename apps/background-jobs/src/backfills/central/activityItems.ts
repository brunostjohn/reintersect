import { Schema } from "effect";
import { discoverActivityItems } from "./activityItemsDiscovery";
import { processActivityItems } from "./activityItemsProcessing";
import { defineBackfill } from "./definition";

export const ActivityItemsBackfill = defineBackfill({
  id: "activity-items",
  title: "Activity items",
  description:
    "Turn each person's unarchived notifications from the 14 days before the run into Activity items, one per subject.",
  completion:
    "The member has an Activity item for every subject their recent notifications were about, unless one already existed.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverActivityItems,
  process: processActivityItems,
});
