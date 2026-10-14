import { Schema } from "effect";
import { discoverConnectedCircleKinds } from "./connectCircleKindAlignDiscovery";
import { processConnectedCircleKind } from "./connectCircleKindAlignProcessing";
import { defineBackfill } from "./definition";

export const ConnectCircleKindAlignBackfill = defineBackfill({
  id: "connect-circle-kind-align",
  title: "Connected circle kinds",
  description:
    "Match each circle with a live connection to the kind its connection needs: chat for a text or announcement channel or another workspace, conversations only for a Discord forum or media channel.",
  completion: "Every circle with a live connection has the kind its connection needs.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverConnectedCircleKinds,
  process: processConnectedCircleKind,
});
