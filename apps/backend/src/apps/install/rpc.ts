import { Rpc, RpcGroup } from "@effect/rpc";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { DbError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  AppInstallConfigInvalidError,
  AppInstallLinkInvalidError,
  AppInstallNotFoundError,
  AppInstallNotPermittedError,
  AppInstallVersionUnavailableError,
  AppNotInstallableError,
  AppReconsentNotRequiredError,
} from "./errors";
import {
  AppInstallApprovalSchema,
  AppInstallDenialSchema,
  AppInstallIdPayload,
  AppInstallRequestPayload,
  AppInstallRequestSchema,
  AppInstallSummarySchema,
  AppReconsentRequestSchema,
  ApproveAppInstallPayload,
  ApproveAppReconsentPayload,
  DenyAppInstallPayload,
  SwitchDevInstallVersionPayload,
} from "./schemas";

export * from "./errors";
export * from "./schemas";

const CONSENT_ERRORS = [AppsDisabledError, DbError] as const;

const LINK_ERRORS = [
  ...CONSENT_ERRORS,
  AppInstallLinkInvalidError,
  AppNotInstallableError,
] as const;

const RECONSENT_ERRORS = [
  ...CONSENT_ERRORS,
  AppInstallNotFoundError,
  AppReconsentNotRequiredError,
  AppNotInstallableError,
] as const;

export class AppInstallsRPC extends RpcGroup.make(
  Rpc.make("GetAppInstallRequest", {
    payload: AppInstallRequestPayload,
    success: AppInstallRequestSchema,
    error: Schema.Union(...LINK_ERRORS),
  }),
  Rpc.make("ApproveAppInstall", {
    payload: ApproveAppInstallPayload,
    success: AppInstallApprovalSchema,
    error: Schema.Union(...LINK_ERRORS, AppInstallNotPermittedError, AppInstallConfigInvalidError),
  }),
  Rpc.make("DenyAppInstall", {
    payload: DenyAppInstallPayload,
    success: AppInstallDenialSchema,
    error: Schema.Union(...CONSENT_ERRORS, AppInstallLinkInvalidError),
  }),
  Rpc.make("GetAppReconsentRequest", {
    payload: AppInstallIdPayload,
    success: AppReconsentRequestSchema,
    error: Schema.Union(...RECONSENT_ERRORS),
  }),
  Rpc.make("ApproveAppReconsent", {
    payload: ApproveAppReconsentPayload,
    success: AppInstallSummarySchema,
    error: Schema.Union(
      ...RECONSENT_ERRORS,
      AppInstallNotPermittedError,
      AppInstallConfigInvalidError,
    ),
  }),
  Rpc.make("UninstallApp", {
    payload: AppInstallIdPayload,
    success: Schema.Void,
    error: Schema.Union(...CONSENT_ERRORS, AppInstallNotFoundError, AppInstallNotPermittedError),
  }),
  Rpc.make("SwitchDevInstallVersion", {
    payload: SwitchDevInstallVersionPayload,
    success: AppInstallSummarySchema,
    error: Schema.Union(
      ...CONSENT_ERRORS,
      AppInstallNotFoundError,
      AppInstallVersionUnavailableError,
      AppNotInstallableError,
    ),
  }),
).middleware(OrgRpcMiddleware) {}
