import { Rpc, RpcGroup } from "@effect/rpc";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { DbError, UnauthorizedError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  CliApiKeyUnavailableError,
  CliDeviceDecidedError,
  CliDeviceNotFoundError,
  CliDeviceRateLimitedError,
  CliDeviceStorageError,
} from "./errors";
import { CliDeviceApprovedSchema, CliDeviceRequestSchema, CliUserCodePayload } from "./schemas";

export {
  CliApiKeyUnavailableError,
  CliDeviceDecidedError,
  CliDeviceNotFoundError,
  CliDeviceRateLimitedError,
  CliDeviceStorageError,
} from "./errors";
export { CliDeviceApprovedSchema, CliDeviceRequestSchema } from "./schemas";

const CLI_DEVICE_ERRORS = [
  AppsDisabledError,
  UnauthorizedError,
  DbError,
  CliDeviceStorageError,
  CliDeviceNotFoundError,
  CliDeviceDecidedError,
  CliDeviceRateLimitedError,
] as const;

export class CliDeviceRPC extends RpcGroup.make(
  Rpc.make("GetCliDeviceRequest", {
    payload: CliUserCodePayload,
    success: CliDeviceRequestSchema,
    error: Schema.Union(...CLI_DEVICE_ERRORS),
  }),
  Rpc.make("ApproveCliDevice", {
    payload: CliUserCodePayload,
    success: CliDeviceApprovedSchema,
    error: Schema.Union(...CLI_DEVICE_ERRORS, CliApiKeyUnavailableError),
  }),
  Rpc.make("DenyCliDevice", {
    payload: CliUserCodePayload,
    success: Schema.Void,
    error: Schema.Union(...CLI_DEVICE_ERRORS),
  }),
).middleware(OrgRpcMiddleware) {}
