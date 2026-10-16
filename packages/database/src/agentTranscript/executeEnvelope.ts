import { Option, Predicate, Schema } from "effect";
import { truncatePreviewText } from "#agentTranscript/previewFields";

const JsonObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export const ConnectorExecuteItemStatus = Schema.Literal(
  "queued",
  "approval-requested",
  "input-requested",
  "connection-required",
  "running",
  "succeeded",
  "failed",
  "denied",
  "expired",
  "timed-out",
);

export type ConnectorExecuteItemStatus = typeof ConnectorExecuteItemStatus.Type;

export const ConnectorToolSource = Schema.Literal("composio", "mcp");

export type ConnectorToolSource = typeof ConnectorToolSource.Type;

export const ConnectorExecuteResponse = Schema.Struct({
  successful: Schema.Boolean,
  data: Schema.Unknown,
  error: Schema.NullOr(Schema.String),
});

export type ConnectorExecuteResponse = typeof ConnectorExecuteResponse.Type;

export const ConnectorApprovalSummary = Schema.Struct({
  appName: Schema.String,
  appId: Schema.optional(Schema.String),
  connectorId: Schema.optional(Schema.String),
  toolTitle: Schema.String,
  summary: Schema.String,
  arguments: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String })),
  destructive: Schema.Boolean,
});

export type ConnectorApprovalSummary = typeof ConnectorApprovalSummary.Type;

export const ConnectorExecuteApproval = Schema.Struct({
  approvalId: Schema.String,
  expiresAt: Schema.String,
  summary: ConnectorApprovalSummary,
});

export type ConnectorExecuteApproval = typeof ConnectorExecuteApproval.Type;

export const ConnectorExecuteInputRequest = Schema.Struct({
  status: Schema.Literal("input-requested"),
  requestId: Schema.String,
  connectorId: Schema.String,
  connectorName: Schema.String,
  toolTitle: Schema.String,
  memberId: Schema.String,
  requests: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      method: Schema.String,
      mode: Schema.optional(Schema.Literal("form")),
      message: Schema.optional(Schema.String),
      requestedSchema: Schema.optional(JsonObject),
    }),
  ),
  expiresAt: Schema.Number,
});

export type ConnectorExecuteInputRequest = typeof ConnectorExecuteInputRequest.Type;

export const ConnectorExecuteConnection = Schema.Struct({
  connectorId: Schema.String,
  requiredScope: Schema.optional(Schema.String),
});

export type ConnectorExecuteConnection = typeof ConnectorExecuteConnection.Type;

export const ConnectorExecuteTruncation = Schema.Struct({
  fullOutputId: Schema.optional(Schema.String),
  originalChars: Schema.Number,
});

export type ConnectorExecuteTruncation = typeof ConnectorExecuteTruncation.Type;

export const ConnectorExecuteConnector = Schema.Struct({ id: Schema.String, name: Schema.String });

export type ConnectorExecuteConnector = typeof ConnectorExecuteConnector.Type;

export const ConnectorExecuteItemFields = Schema.Struct({
  status: Schema.optional(ConnectorExecuteItemStatus),
  source: Schema.optional(ConnectorToolSource),
  toolkit: Schema.optional(Schema.String),
  toolkitName: Schema.optional(Schema.String),
  connector: Schema.optional(ConnectorExecuteConnector),
  approval: Schema.optional(ConnectorExecuteApproval),
  input: Schema.optional(ConnectorExecuteInputRequest),
  connection: Schema.optional(ConnectorExecuteConnection),
  truncated: Schema.optional(ConnectorExecuteTruncation),
});

export type ConnectorExecuteItemFields = typeof ConnectorExecuteItemFields.Type;

export const ConnectorExecuteResult = Schema.Struct({
  index: Schema.Number,
  tool_slug: Schema.optional(Schema.NullOr(Schema.String)),
  response: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
  ...ConnectorExecuteItemFields.fields,
});

export type ConnectorExecuteResult = typeof ConnectorExecuteResult.Type;

export const ConnectorExecuteOutput = Schema.Struct({
  successful: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({ results: Schema.optional(Schema.Array(ConnectorExecuteResult)) }),
    ),
  ),
  fullOutputs: Schema.optional(JsonObject),
});

export type ConnectorExecuteOutput = typeof ConnectorExecuteOutput.Type;

export const ConnectorExecuteItem = Schema.Struct({
  index: Schema.Number,
  tool_slug: Schema.String,
  source: ConnectorToolSource,
  toolkit: Schema.String,
  toolkitName: Schema.String,
  connector: Schema.optional(ConnectorExecuteConnector),
  status: ConnectorExecuteItemStatus,
  response: Schema.optional(ConnectorExecuteResponse),
  error: Schema.optional(Schema.String),
  approval: Schema.optional(ConnectorExecuteApproval),
  input: Schema.optional(ConnectorExecuteInputRequest),
  connection: Schema.optional(ConnectorExecuteConnection),
  truncated: Schema.optional(ConnectorExecuteTruncation),
});

export type ConnectorExecuteItem = typeof ConnectorExecuteItem.Type;

export const ConnectorExecuteEnvelope = Schema.Struct({
  successful: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  logId: Schema.Null,
  data: Schema.Struct({ results: Schema.Array(ConnectorExecuteItem) }),
  fullOutputs: Schema.optional(JsonObject),
});

export type ConnectorExecuteEnvelope = typeof ConnectorExecuteEnvelope.Type;

export const SETTLED_CONNECTOR_EXECUTE_STATUSES: ReadonlyArray<ConnectorExecuteItemStatus> = [
  "connection-required",
  "succeeded",
  "failed",
  "denied",
  "expired",
  "timed-out",
];

const CONNECTOR_EXECUTE_PREVIEW_ERROR_MAX_LENGTH = 300;

const ConnectorExecuteResultPreviewFields = Schema.Struct({
  status: Schema.optional(ConnectorExecuteItemStatus),
  source: Schema.optional(ConnectorToolSource),
  toolkit: Schema.optional(Schema.String),
  toolkitName: Schema.optional(Schema.String),
  connector: Schema.optional(ConnectorExecuteConnector),
  error: Schema.optional(Schema.Unknown),
  truncated: Schema.optional(ConnectorExecuteTruncation),
  approval: Schema.optional(Schema.Struct({ approvalId: Schema.String })),
});

export type ConnectorExecuteResultPreview = Omit<
  typeof ConnectorExecuteResultPreviewFields.Type,
  "error"
> & { readonly error?: string };

export const connectorExecuteResultPreview = (result: unknown): ConnectorExecuteResultPreview =>
  Option.match(Schema.decodeUnknownOption(ConnectorExecuteResultPreviewFields)(result), {
    onNone: () => ({}),
    onSome: ({ error, ...fields }) => ({
      ...fields,
      ...(fields.status !== undefined && Predicate.isString(error)
        ? { error: truncatePreviewText(error, CONNECTOR_EXECUTE_PREVIEW_ERROR_MAX_LENGTH) }
        : {}),
    }),
  });
