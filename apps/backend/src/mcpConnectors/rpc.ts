import { Rpc, RpcGroup } from "@effect/rpc";
import { GenericError } from "@reintersect/effect/errors";
import {
  McpConnectorNotFoundError,
  McpOAuthDiscoveryError,
  McpOAuthRegistrationError,
  McpOAuthStorageError,
} from "@reintersect/effect/services/mcpOAuthErrors";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { DbError, UnauthorizedError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  McpConnectorApprovalNotAllowedError,
  McpConnectorDuplicateError,
  McpConnectorManagedByAppError,
  McpConnectorSnapshotChangedError,
  McpConnectorToolUnknownError,
} from "./errors";
import {
  AddMcpConnectorPayload,
  McpConnectorIdPayload,
  McpConnectorSnapshotSchema,
  McpConnectorSummarySchema,
  SetMcpConnectorEnabledPayload,
  StartMcpConnectionPayload,
  StartMcpConnectionSchema,
  UpdateMcpConnectorToolsPayload,
} from "./schemas";

export * from "./errors";
export * from "./schemas";

const ADMIN_ERRORS = [AppsDisabledError, UnauthorizedError, DbError] as const;

const CONNECTOR_ERRORS = [...ADMIN_ERRORS, McpConnectorNotFoundError] as const;

const MEMBER_CONNECTION_ERRORS = [AppsDisabledError, DbError, McpConnectorNotFoundError] as const;

export class McpConnectorsRPC extends RpcGroup.make(
  Rpc.make("AddMcpConnector", {
    payload: AddMcpConnectorPayload,
    success: McpConnectorSummarySchema,
    error: Schema.Union(
      ...ADMIN_ERRORS,
      McpConnectorDuplicateError,
      McpOAuthDiscoveryError,
      McpOAuthRegistrationError,
      McpOAuthStorageError,
    ),
  }),
  Rpc.make("ListMcpConnectorSnapshots", {
    success: Schema.Array(McpConnectorSnapshotSchema),
    error: Schema.Union(...ADMIN_ERRORS),
  }),
  Rpc.make("UpdateMcpConnectorTools", {
    payload: UpdateMcpConnectorToolsPayload,
    success: McpConnectorSnapshotSchema,
    error: Schema.Union(
      ...CONNECTOR_ERRORS,
      McpConnectorSnapshotChangedError,
      McpConnectorToolUnknownError,
      McpConnectorApprovalNotAllowedError,
    ),
  }),
  Rpc.make("SetMcpConnectorEnabled", {
    payload: SetMcpConnectorEnabledPayload,
    success: McpConnectorSummarySchema,
    error: Schema.Union(...CONNECTOR_ERRORS),
  }),
  Rpc.make("RemoveMcpConnector", {
    payload: McpConnectorIdPayload,
    success: Schema.Void,
    error: Schema.Union(...CONNECTOR_ERRORS, McpConnectorManagedByAppError),
  }),
  Rpc.make("RefreshMcpConnectorSnapshot", {
    payload: McpConnectorIdPayload,
    success: Schema.Void,
    error: Schema.Union(...CONNECTOR_ERRORS, GenericError),
  }),
  Rpc.make("DisconnectMcpConnection", {
    payload: McpConnectorIdPayload,
    success: Schema.Void,
    error: Schema.Union(...MEMBER_CONNECTION_ERRORS),
  }),
  Rpc.make("StartMcpConnection", {
    payload: StartMcpConnectionPayload,
    success: StartMcpConnectionSchema,
    error: Schema.Union(...MEMBER_CONNECTION_ERRORS, McpOAuthStorageError),
  }),
).middleware(OrgRpcMiddleware) {}
