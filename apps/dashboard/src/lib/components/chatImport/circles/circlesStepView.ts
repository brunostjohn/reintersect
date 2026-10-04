import type { ChatImportRow } from "$lib/components/chatImport/types";
import { Array } from "effect";
import { circlesCreationPhase } from "./circlesCreation";

export type CirclesStepView =
  | "creating"
  | "creationFailed"
  | "created"
  | "reconnect"
  | "proposing"
  | "proposalFailed"
  | "empty"
  | "reviewing";

export interface CirclesStepViewOptions {
  readonly row:
    | Pick<ChatImportRow, "proposalStatus" | "circlesStatus" | "failureCode">
    | null
    | undefined;
  readonly reviewing: boolean;
  readonly channels: number;
}

const SETTLED_PROPOSAL: readonly ChatImportRow["proposalStatus"][] = ["completed", "skipped"];

const confirmedView = (
  status: ChatImportRow["circlesStatus"] | undefined,
  channels: number,
): CirclesStepView => {
  const creation = circlesCreationPhase(status);

  if (creation === "creating") return "creating";
  if (creation === "failed") return "creationFailed";

  return channels === 0 ? "empty" : "created";
};

export const circlesStepView = ({
  row,
  reviewing,
  channels,
}: CirclesStepViewOptions): CirclesStepView => {
  const proposal = row?.proposalStatus ?? "idle";

  if (reviewing) return confirmedView(row?.circlesStatus, channels);
  if (row?.failureCode === "scopeMissing") return "reconnect";
  if (proposal === "failed") return "proposalFailed";
  if (!Array.contains(SETTLED_PROPOSAL, proposal)) return "proposing";

  return channels === 0 ? "empty" : "reviewing";
};

export const showsWorkbench = (view: CirclesStepView) => view === "reviewing" || view === "created";
