import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverWorkspacesMissingPersons } from "./personMembersDiscovery";
import { processWorkspacePersonMembers } from "./personMembersProcessing";

export const PersonMembersBackfill = defineBackfill({
  id: "person-members",
  title: "People for members",
  description:
    "Give every member a Person, the identity voice memos, meetings and promises point at. A person who was already known by the member's email becomes that member's Person.",
  completion: "Every member created by the cutoff has a Person.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingPersons,
  process: processWorkspacePersonMembers,
});
