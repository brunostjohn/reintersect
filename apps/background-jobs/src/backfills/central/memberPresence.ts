import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverWorkspacesMissingPresence } from "./memberPresenceDiscovery";
import { processWorkspaceMemberPresence } from "./memberPresenceProcessing";

export const MemberPresenceBackfill = defineBackfill({
  id: "member-presence",
  title: "Member status and presence",
  description:
    "Copy each member's presence override, custom status and call stamp into its own presence row, so the legacy columns on the member can be dropped. Members with none of them read the same without a row.",
  completion:
    "Every member created by the cutoff with a status, override or call stamp has a presence row.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingPresence,
  process: processWorkspaceMemberPresence,
});
