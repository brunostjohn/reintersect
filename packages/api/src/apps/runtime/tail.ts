import { Option, Schema } from "effect";
import { ReintersectAppRuntimeIdSchema, reintersectAppScriptOwner } from "./target";

export const REINTERSECT_APP_RUNTIME_LOG_LINES_MAX = 100;

export const REINTERSECT_APP_RUNTIME_EXCEPTIONS_MAX = 20;

export const REINTERSECT_APP_RUNTIME_MESSAGE_MAX_LENGTH = 2000;

export const REINTERSECT_APP_RUNTIME_EXCEPTION_NAME_MAX_LENGTH = 1000;

export const REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX = 100;

const ShortTextSchema = Schema.String.pipe(Schema.maxLength(64));

const MessageSchema = Schema.String.pipe(
  Schema.maxLength(REINTERSECT_APP_RUNTIME_MESSAGE_MAX_LENGTH),
);

export const ReintersectAppRuntimeLogLineSchema = Schema.Struct({
  level: ShortTextSchema,
  timestamp: Schema.Number,
  message: MessageSchema,
});

export const ReintersectAppRuntimeExceptionSchema = Schema.Struct({
  name: Schema.String.pipe(Schema.maxLength(REINTERSECT_APP_RUNTIME_EXCEPTION_NAME_MAX_LENGTH)),
  message: MessageSchema,
  timestamp: Schema.Number,
});

export const ReintersectAppRuntimeTailEntrySchema = Schema.Struct({
  deliveryId: Schema.NullOr(Schema.String.pipe(Schema.maxLength(128))),
  appId: ReintersectAppRuntimeIdSchema,
  installId: Schema.NullOr(ReintersectAppRuntimeIdSchema),
  versionId: ReintersectAppRuntimeIdSchema,
  scriptName: Schema.String.pipe(Schema.maxLength(256)),
  outcome: ShortTextSchema,
  eventTimestamp: Schema.NullOr(Schema.Number),
  cpuTime: Schema.Number,
  wallTime: Schema.Number,
  truncated: Schema.Boolean,
  logs: Schema.Array(ReintersectAppRuntimeLogLineSchema).pipe(
    Schema.maxItems(REINTERSECT_APP_RUNTIME_LOG_LINES_MAX),
  ),
  exceptions: Schema.Array(ReintersectAppRuntimeExceptionSchema).pipe(
    Schema.maxItems(REINTERSECT_APP_RUNTIME_EXCEPTIONS_MAX),
  ),
  droppedLogs: Schema.Number,
}).pipe(
  Schema.filter(({ appId, scriptName }) =>
    Option.contains(reintersectAppScriptOwner(scriptName), appId),
  ),
);
export type ReintersectAppRuntimeTailEntry = typeof ReintersectAppRuntimeTailEntrySchema.Type;

export const ReintersectAppRuntimeLogsRequestSchema = Schema.Struct({
  entries: Schema.Array(ReintersectAppRuntimeTailEntrySchema).pipe(
    Schema.maxItems(REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX),
  ),
});
