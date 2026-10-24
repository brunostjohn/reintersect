import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverSweptCircles } from "./quietSweepRestoreDiscovery";
import { restoreSweptConversations } from "./quietSweepRestoreProcessing";

export const QuietSweepRestoreBackfill = defineBackfill({
  id: "quiet-sweep-restore",
  title: "Quiet sweep restore",
  description:
    "Put back the Done and Decided conversations the old quiet sweep moved to Quiet, and remove that move from their history. A conversation that changed since the sweep stays as it is.",
  completion:
    "No conversation in the circle is Quiet because the sweep moved it from Done or Decided.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverSweptCircles,
  process: restoreSweptConversations,
});
