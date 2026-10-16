import type { CliDeviceDecidedError, CliDeviceRequestSchema } from "@reintersect/backend/client";

export type CliDeviceRequest = typeof CliDeviceRequestSchema.Type;

export type CliDecision = CliDeviceDecidedError["decision"];

export type CliPending = "approve" | "deny";

export type CliRequestProblem = "keyUnavailable" | "failed";

export type CliPanelStage = "pending" | "approved" | "denied";

export type CliHeaderTone = "neutral" | "warning" | "success";

export type CliApprovalViewState =
  | { readonly _tag: "loading" }
  | { readonly _tag: "failed" }
  | { readonly _tag: "notFound" }
  | { readonly _tag: "used"; readonly decision: CliDecision }
  | { readonly _tag: "unavailable" }
  | {
      readonly _tag: "pending";
      readonly request: CliDeviceRequest;
      readonly problem?: CliRequestProblem;
    }
  | { readonly _tag: "approved"; readonly request: CliDeviceRequest }
  | { readonly _tag: "denied"; readonly request: CliDeviceRequest };
