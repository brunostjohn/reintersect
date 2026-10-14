import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverDmUploadLinks } from "./dmUploadLinksDiscovery";
import { processDmUploadLinks } from "./dmUploadLinksProcessing";

export const DmUploadLinksBackfill = defineBackfill({
  id: "dm-upload-links",
  title: "Direct message upload links",
  description:
    "Link the uploads in older direct messages to their message, so they show in the message's attachment tray.",
  completion:
    "Every upload of the member's that a direct message still references is linked to that message.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverDmUploadLinks,
  process: processDmUploadLinks,
});
