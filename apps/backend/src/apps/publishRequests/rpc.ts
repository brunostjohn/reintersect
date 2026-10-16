import { Rpc, RpcGroup } from "@effect/rpc";
import { Schema } from "effect";
import { AppInstallConfigInvalidError, AppNotInstallableError } from "#apps/install/errors";
import { AppsDisabledError } from "#apps/registry/errors";
import { DbError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  AppPublishFailedError,
  AppPublishRequestBlockedError,
  AppPublishRequestDecidedError,
  AppPublishRequestNotFoundError,
  AppPublishRequestNotPermittedError,
} from "./errors";
import {
  AppPublishRequestPayload,
  AppPublishRequestViewSchema,
  ApproveAppPublishRequestPayload,
} from "./schemas";

export * from "./errors";
export * from "./schemas";

const REQUEST_ERRORS = [AppsDisabledError, DbError, AppPublishRequestNotFoundError] as const;

const DECISION_ERRORS = [
  ...REQUEST_ERRORS,
  AppPublishRequestNotPermittedError,
  AppPublishRequestDecidedError,
] as const;

export class AppPublishRequestsRPC extends RpcGroup.make(
  Rpc.make("GetAppPublishRequest", {
    payload: AppPublishRequestPayload,
    success: AppPublishRequestViewSchema,
    error: Schema.Union(...REQUEST_ERRORS),
  }),
  Rpc.make("ApproveAppPublishRequest", {
    payload: ApproveAppPublishRequestPayload,
    success: AppPublishRequestViewSchema,
    error: Schema.Union(
      ...DECISION_ERRORS,
      AppPublishRequestBlockedError,
      AppPublishFailedError,
      AppInstallConfigInvalidError,
      AppNotInstallableError,
    ),
  }),
  Rpc.make("DeclineAppPublishRequest", {
    payload: AppPublishRequestPayload,
    success: AppPublishRequestViewSchema,
    error: Schema.Union(...DECISION_ERRORS),
  }),
).middleware(OrgRpcMiddleware) {}
