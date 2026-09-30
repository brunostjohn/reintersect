import type { WorkspaceCallSetting } from "@reintersect/zero/mutations";

export type CallSettingsValues = Readonly<Record<WorkspaceCallSetting, boolean>>;

export type CallSettingsView =
  | { readonly status: "loading" | "unavailable" | "failed" }
  | {
      readonly status: "ready";
      readonly settings: CallSettingsValues;
      readonly editable: boolean;
    };
