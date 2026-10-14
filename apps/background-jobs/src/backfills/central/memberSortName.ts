import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverWorkspacesWithStaleSortNames } from "./memberSortNameDiscovery";
import { processWorkspaceSortNames } from "./memberSortNameProcessing";

export const MemberSortNameBackfill = defineBackfill({
  id: "member-sort-name",
  title: "People A to Z",
  description:
    "Fill each member's sort name from their display name, so Everyone on the People page pages A to Z.",
  completion: "Every member's sort name matches their current display name.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesWithStaleSortNames,
  process: processWorkspaceSortNames,
});
