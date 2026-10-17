import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverWorkspacesMissingReadState } from "./teamMemberReadStateDiscovery";
import { processWorkspaceTeamMemberReadState } from "./teamMemberReadStateProcessing";

export const TeamMemberReadStateBackfill = defineBackfill({
  id: "team-member-read-state",
  title: "Circle read marks",
  description:
    "Copy each circle membership's last seen activity and chat read mark into its own read state row, so the legacy columns on the membership can be dropped.",
  completion: "Every circle membership created by the cutoff has a read state row.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingReadState,
  process: processWorkspaceTeamMemberReadState,
});
