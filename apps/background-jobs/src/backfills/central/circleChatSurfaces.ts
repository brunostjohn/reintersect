import { Schema } from "effect";
import { discoverCircleChatSurfaces } from "./circleChatSurfacesDiscovery";
import { processCircleChatSurfaces } from "./circleChatSurfacesProcessing";
import { defineBackfill } from "./definition";

export const CircleChatSurfacesBackfill = defineBackfill({
  id: "circle-chat-surfaces",
  title: "Circle chat surfaces",
  description:
    "Give every conversation that predates circle chat its card, participants and place in the chat, and stamp older replies and uploads with their circle.",
  completion:
    "The circle's older replies and uploads carry their circle, and every visible conversation has its card, its participants and, in a chat circle, its anchor.",
  version: 2,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverCircleChatSurfaces,
  process: processCircleChatSurfaces,
});
