import type { UpdateNeededReason } from "@reintersect/database/zero";

export type ZeroUpdateReasonType = UpdateNeededReason["type"];

export type AppUpdateSeverity = "soft" | "blocking";

export type AppUpdateTrigger = "click" | "navigation" | "hidden_tab" | "zero_warning";

export type ActivationOutcome = "controller-changed" | "timeout" | "no-waiting-worker";
