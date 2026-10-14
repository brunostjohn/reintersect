import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverEveryoneCircles } from "./everyoneCirclesDiscovery";
import { processEveryoneCircle } from "./everyoneCirclesProcessing";

export const EveryoneCirclesBackfill = defineBackfill({
  id: "everyone-circles",
  title: "Everyone's circle",
  description:
    "Make each workspace's oldest public General circle the circle everyone is in, and join every active member to it.",
  completion: "The workspace has a circle everyone is in, and every active member has joined it.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverEveryoneCircles,
  process: processEveryoneCircle,
});
