import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverCirclesMissingPeeks } from "./publicCirclePeekRowsDiscovery";
import { processCircleMissingPeeks } from "./publicCirclePeekRowsProcessing";

export const PublicCirclePeekRowsBackfill = defineBackfill({
  id: "public-circle-peek-rows",
  title: "Public circle peeks",
  description:
    "Give every active member with no membership of a public circle a peeking one, so they can read the circle and its memory without joining it.",
  completion:
    "Every active member has a membership of the public circle, peeking if they had none.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverCirclesMissingPeeks,
  process: processCircleMissingPeeks,
});
