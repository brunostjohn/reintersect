import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverCopiedWhyCircles } from "./statusChangeWhyCopiesDiscovery";
import { clearCopiedWhys } from "./statusChangeWhyCopiesProcessing";

export const StatusChangeWhyCopiesBackfill = defineBackfill({
  id: "status-change-why-copies",
  title: "Status change why copies",
  description:
    "Clear the message text earlier status changes copied into their why. The app shows the cited message itself, so only Agreed statements written by the settled task, a call or a voice memo keep a why.",
  completion: "No status change in the circle keeps a copy of message text as its why.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverCopiedWhyCircles,
  process: clearCopiedWhys,
});
