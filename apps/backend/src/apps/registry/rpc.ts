import { Rpc, RpcGroup } from "@effect/rpc";
import { AppVersionNotDeployableError } from "@reintersect/effect/services/appRuntimeErrors";
import {
  HostedRepositoryGithubUnavailableError,
  HostedRepositoryMoveInProgressError,
  HostedRepositoryMoveRefusedError,
  HostedRepositoryNameTakenError,
} from "@reintersect/effect/services/hostedRepositoryErrors";
import { Schema } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  AppDeliveriesPageSchema,
  AppDeliveryPayload,
  AppDeliverySchema,
  AppRollbackSchema,
  AppRuntimeLogsSchema,
  ListAppDeliveriesPayload,
  ReadAppRuntimeLogsPayload,
  ResumedAppDeliveriesSchema,
  RollbackAppVersionPayload,
} from "./activitySchemas";
import {
  AppArchivedError,
  AppDeliveryNotFoundError,
  AppDeliveryNotReplayableError,
  AppDomainLookupFailedError,
  AppDomainNotAllowedError,
  AppDomainNotFoundError,
  AppEnvVarNotFoundError,
  AppFieldManagedByManifestError,
  AppGithubRepositoryNotFoundError,
  AppGithubRepositoryUnverifiedError,
  AppGithubTrustNotFoundError,
  AppGithubUnavailableError,
  AppIconRejectedError,
  AppIconSetInCodeError,
  AppIconUploadFailedError,
  AppMcpHostUnverifiedError,
  AppNotFoundError,
  AppNotHostedError,
  AppRegistryLimitError,
  AppRollbackFailedError,
  AppRuntimeLogsUnavailableError,
  AppSecretStorageError,
  AppSlugUnavailableError,
  AppSourceMoveUnavailableError,
  AppSourceNotFoundError,
  AppsDisabledError,
} from "./errors";
import {
  AppGithubRepositoriesSchema,
  AppGithubTrustScopesSchema,
  ListAppGithubRepositoriesPayload,
  ListAppGithubTrustScopesPayload,
} from "./githubSchemas";
import { AppIconSchema, SetAppIconPayload } from "./iconSchemas";
import {
  AddAppDomainPayload,
  AddAppGithubTrustPayload,
  AppClientSecretSchema,
  AppDomainPayload,
  AppDomainSchema,
  AppEnvVarKeyPayload,
  AppEnvVarSchema,
  AppGithubTrustPayload,
  AppGithubTrustSchema,
  AppIdPayload,
  AppSigningSecretSchema,
  AppSummarySchema,
  ArchivedAppSchema,
  CreateAppPayload,
  CreatedAppSchema,
  SavedAppEnvVarSchema,
  SetAppEnvVarPayload,
  SetAppRedirectUrisPayload,
  UpdateAppPayload,
} from "./schemas";
import {
  AppSourceGithubTargetSchema,
  MoveAppSourceToGithubPayload,
  MovedAppSourceSchema,
} from "./sourceSchemas";

export * from "./activitySchemas";
export * from "./errors";
export * from "./githubSchemas";
export * from "./iconSchemas";
export * from "./schemas";
export * from "./sourceSchemas";

const APP_ACCESS_ERRORS = [AppsDisabledError, UnauthorizedError, DbError] as const;

const MANAGED_APP_ERRORS = [...APP_ACCESS_ERRORS, AppNotFoundError, AppArchivedError] as const;

export class AppsRPC extends RpcGroup.make(
  Rpc.make("ListApps", {
    success: Schema.Array(AppSummarySchema),
    error: Schema.Union(...APP_ACCESS_ERRORS),
  }),
  Rpc.make("CreateApp", {
    payload: CreateAppPayload,
    success: CreatedAppSchema,
    error: Schema.Union(...APP_ACCESS_ERRORS, AppSlugUnavailableError, AppSecretStorageError),
  }),
  Rpc.make("UpdateApp", {
    payload: UpdateAppPayload,
    success: AppSummarySchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppFieldManagedByManifestError,
      AppMcpHostUnverifiedError,
    ),
  }),
  Rpc.make("SetAppIcon", {
    payload: SetAppIconPayload,
    success: AppIconSchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppIconRejectedError,
      AppIconSetInCodeError,
      AppIconUploadFailedError,
    ),
  }),
  Rpc.make("SetAppRedirectUris", {
    payload: SetAppRedirectUrisPayload,
    success: AppSummarySchema,
    error: Schema.Union(...MANAGED_APP_ERRORS),
  }),
  Rpc.make("ArchiveApp", {
    payload: AppIdPayload,
    success: ArchivedAppSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS),
  }),
  Rpc.make("RotateAppClientSecret", {
    payload: AppIdPayload,
    success: AppClientSecretSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS),
  }),
  Rpc.make("RotateAppSigningSecret", {
    payload: AppIdPayload,
    success: AppSigningSecretSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppSecretStorageError),
  }),
  Rpc.make("ListAppEnvVars", {
    payload: AppIdPayload,
    success: Schema.Array(AppEnvVarSchema),
    error: Schema.Union(...MANAGED_APP_ERRORS, AppSecretStorageError),
  }),
  Rpc.make("SetAppEnvVar", {
    payload: SetAppEnvVarPayload,
    success: SavedAppEnvVarSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppRegistryLimitError, AppSecretStorageError),
  }),
  Rpc.make("DeleteAppEnvVar", {
    payload: AppEnvVarKeyPayload,
    success: Schema.Void,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppEnvVarNotFoundError),
  }),
  Rpc.make("AddAppDomain", {
    payload: AddAppDomainPayload,
    success: AppDomainSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppDomainNotAllowedError, AppRegistryLimitError),
  }),
  Rpc.make("VerifyAppDomain", {
    payload: AppDomainPayload,
    success: AppDomainSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppDomainNotFoundError, AppDomainLookupFailedError),
  }),
  Rpc.make("RemoveAppDomain", {
    payload: AppDomainPayload,
    success: Schema.Void,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppDomainNotFoundError),
  }),
  Rpc.make("AddAppGithubTrust", {
    payload: AddAppGithubTrustPayload,
    success: AppGithubTrustSchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppGithubRepositoryNotFoundError,
      AppGithubRepositoryUnverifiedError,
      AppRegistryLimitError,
    ),
  }),
  Rpc.make("ListAppGithubRepositories", {
    payload: ListAppGithubRepositoriesPayload,
    success: AppGithubRepositoriesSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppGithubUnavailableError),
  }),
  Rpc.make("ListAppGithubTrustScopes", {
    payload: ListAppGithubTrustScopesPayload,
    success: AppGithubTrustScopesSchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppGithubRepositoryNotFoundError,
      AppGithubUnavailableError,
    ),
  }),
  Rpc.make("RemoveAppGithubTrust", {
    payload: AppGithubTrustPayload,
    success: Schema.Void,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppGithubTrustNotFoundError),
  }),
  Rpc.make("GetAppSourceGithubTarget", {
    payload: AppIdPayload,
    success: AppSourceGithubTargetSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS),
  }),
  Rpc.make("MoveAppSourceToGithub", {
    payload: MoveAppSourceToGithubPayload,
    success: MovedAppSourceSchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppSourceNotFoundError,
      HostedRepositoryMoveRefusedError,
      HostedRepositoryMoveInProgressError,
      HostedRepositoryGithubUnavailableError,
      HostedRepositoryNameTakenError,
      AppGithubUnavailableError,
      AppSourceMoveUnavailableError,
    ),
  }),
  Rpc.make("ListAppDeliveries", {
    payload: ListAppDeliveriesPayload,
    success: AppDeliveriesPageSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppDeliveryNotFoundError),
  }),
  Rpc.make("ReplayAppDelivery", {
    payload: AppDeliveryPayload,
    success: AppDeliverySchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppDeliveryNotFoundError,
      AppDeliveryNotReplayableError,
    ),
  }),
  Rpc.make("ResumeAppDeliveries", {
    payload: AppIdPayload,
    success: ResumedAppDeliveriesSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS),
  }),
  Rpc.make("ReadAppRuntimeLogs", {
    payload: ReadAppRuntimeLogsPayload,
    success: AppRuntimeLogsSchema,
    error: Schema.Union(...MANAGED_APP_ERRORS, AppNotHostedError, AppRuntimeLogsUnavailableError),
  }),
  Rpc.make("RollbackAppVersion", {
    payload: RollbackAppVersionPayload,
    success: AppRollbackSchema,
    error: Schema.Union(
      ...MANAGED_APP_ERRORS,
      AppNotHostedError,
      AppVersionNotDeployableError,
      AppMcpHostUnverifiedError,
      AppRollbackFailedError,
    ),
  }),
).middleware(OrgRpcMiddleware) {}
