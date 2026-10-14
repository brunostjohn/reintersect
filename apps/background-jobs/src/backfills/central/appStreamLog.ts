import { Schema } from "effect";
import { discoverAppStreamLog } from "./appStreamLogDiscovery";
import { processAppStreamLog } from "./appStreamLogProcessing";
import { defineBackfill } from "./definition";

export const AppStreamLogBackfill = defineBackfill({
  id: "app-stream-log",
  title: "App event log",
  description:
    "Give every app event that arrived before the app log existed its row in the circle's log: one for the event that started each thread and one for each later event the app sent.",
  completion:
    "Every thread the app stream started and every later event its own personas sent has one row in the app log.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverAppStreamLog,
  process: processAppStreamLog,
});
