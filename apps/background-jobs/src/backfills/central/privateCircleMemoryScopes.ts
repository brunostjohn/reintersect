import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverPrivateCircles } from "./privateCircleMemoryScopesDiscovery";
import { processPrivateCircleMemoryScopes } from "./privateCircleMemoryScopesProcessing";

export const PrivateCircleMemoryScopesBackfill = defineBackfill({
  id: "private-circle-memory-scopes",
  title: "Private circle memory scopes",
  description:
    "Narrow the workspace and repository memories learned in a private circle to that circle, the same way a circle going private narrows them, and retire the ones no circle fits.",
  completion:
    "No current workspace, repository or circle memory reaches anyone who can't read the private circle it was learned in.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverPrivateCircles,
  process: processPrivateCircleMemoryScopes,
});
