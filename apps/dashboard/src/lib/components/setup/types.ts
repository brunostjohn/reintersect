import type { SetupChecklistState } from "./useSetupChecklist.svelte";

export type HomeSetupChecklist = Pick<
  SetupChecklistState,
  | "ready"
  | "settled"
  | "visible"
  | "workspaceName"
  | "items"
  | "openItems"
  | "doneCount"
  | "total"
  | "dismiss"
  | "select"
  | "skip"
>;
