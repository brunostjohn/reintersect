import type { UpdateNeededReason } from "@reintersect/database/zero";

export type ZeroUpdateReasonType = UpdateNeededReason["type"];

export type AppUpdateSeverity = "soft" | "blocking";

export type AppUpdateTrigger =
  | "click"
  | "navigation"
  | "hidden_tab"
  | "zero_warning"
  | "another_tab";

export interface AppUpdateProperties {
  trigger: AppUpdateTrigger;
  severity: AppUpdateSeverity;
  sw_waiting: boolean;
  kit_updated: boolean;
  zero_reason?: ZeroUpdateReasonType;
}

export type InstallOutcome = "ready" | "installing" | "install-failed";

export type ActivationOutcome =
  | "controller-changed"
  | "activated"
  | "timeout"
  | "no-waiting-worker"
  | "installing";

export type AppUpdateProblem = "installing" | "install-failed" | "timeout";
