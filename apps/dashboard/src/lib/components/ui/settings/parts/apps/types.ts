import type { AppDetailResult } from "@reintersect/zero";
import type { Effect } from "effect";
import type { AppsRPCClient } from "$lib/effect";

type AppsClient = Effect.Effect.Success<typeof AppsRPCClient>;

export type AppDetail = NonNullable<AppDetailResult>;

export type AppVersion = AppDetail["versions"][number];

export type AppDomain = AppDetail["domains"][number];

export type AppInstall = AppDetail["installs"][number];

export type AppSourceRepository = NonNullable<AppDetail["sourceRepository"]>;

export type AppEnvVar = Effect.Effect.Success<ReturnType<AppsClient["ListAppEnvVars"]>>[number];

export type AppEnvironmentName = AppEnvVar["environment"];

export type AppDeliveriesPage = Effect.Effect.Success<ReturnType<AppsClient["ListAppDeliveries"]>>;

export type AppDelivery = AppDeliveriesPage["deliveries"][number];

export type AppDeliveryStatus = AppDelivery["status"];

export type AppDeliveryFailure = NonNullable<AppDelivery["failure"]>;

export type AppRuntimeLogEntry = Effect.Effect.Success<
  ReturnType<AppsClient["ReadAppRuntimeLogs"]>
>[number];

export type CreateAppResult = Effect.Effect.Success<ReturnType<AppsClient["CreateApp"]>>;

export type ArchiveAppResult = Effect.Effect.Success<ReturnType<AppsClient["ArchiveApp"]>>;

export type SetAppEnvVarResult = Effect.Effect.Success<ReturnType<AppsClient["SetAppEnvVar"]>>;

export type RollbackAppVersionResult = Effect.Effect.Success<
  ReturnType<AppsClient["RollbackAppVersion"]>
>;

export type AppRuntimeWarning = NonNullable<SetAppEnvVarResult["runtimeWarning"]>;

export type AppGithubRepositories = Effect.Effect.Success<
  ReturnType<AppsClient["ListAppGithubRepositories"]>
>;

export type AppGithubRepositoryOption = Extract<
  AppGithubRepositories,
  { readonly _tag: "Connected" }
>["repositories"][number];

export type AppGithubTrustScopes = Effect.Effect.Success<
  ReturnType<AppsClient["ListAppGithubTrustScopes"]>
>;

export type AppSourceGithubTarget = Effect.Effect.Success<
  ReturnType<AppsClient["GetAppSourceGithubTarget"]>
>;

export type AppSourceGithubUnavailable = Extract<
  AppSourceGithubTarget,
  { readonly status: "unavailable" }
>;

export type AppSourceGithubReason = AppSourceGithubUnavailable["reason"];

export type AppSourceMoveState = "idle" | "moving" | "failed";

export interface AppSourceMoveSnapshot {
  readonly state: AppSourceMoveState;
  readonly targetId: string | null;
  readonly retiredAt: number | null;
}

export type AppDeliveryFilter = "all" | "failed" | "dead";

export type WorkspaceInstallAction =
  | { readonly _tag: "hidden" }
  | { readonly _tag: "available"; readonly href: string }
  | { readonly _tag: "blocked"; readonly reason: string };

export interface AppMember {
  readonly id: string;
  readonly name: string;
}

export interface AppEnvVarDraft {
  readonly key: string;
  readonly value: string;
  readonly secret: boolean;
}
