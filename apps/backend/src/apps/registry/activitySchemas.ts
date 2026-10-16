import { APP_DELIVERY_FAILURE_CODES } from "@reintersect/effect/services/appDeliveryErrors";
import { AppRuntimeLogEntrySchema } from "@reintersect/effect/services/appRuntimeLogSchemas";
import { Schema } from "effect";
import { AppIdSchema } from "./schemas";

export const APP_DELIVERIES_PAGE_SIZE = 50;
export const APP_RUNTIME_LOGS_MAX = 200;

export const AppDeliveryClassSchema = Schema.Literal("interactive", "lifecycle");
export const AppDeliveryStatusSchema = Schema.Literal("pending", "delivered", "failed", "dead");
export const AppDeliveryFailureSchema = Schema.Literal(...APP_DELIVERY_FAILURE_CODES);

export const AppDeliverySchema = Schema.Struct({
  id: Schema.String,
  class: AppDeliveryClassSchema,
  type: Schema.String,
  status: AppDeliveryStatusSchema,
  attempts: Schema.Int,
  failure: Schema.NullOr(AppDeliveryFailureSchema),
  responseStatus: Schema.NullOr(Schema.Int),
  latencyMs: Schema.NullOr(Schema.Int),
  installId: Schema.NullOr(Schema.String),
  versionId: Schema.String,
  createdAt: Schema.Date,
  deliveredAt: Schema.NullOr(Schema.Date),
  nextAttemptAt: Schema.NullOr(Schema.Date),
});

export const AppDeliveriesPageSchema = Schema.Struct({
  deliveries: Schema.Array(AppDeliverySchema),
  nextCursor: Schema.NullOr(Schema.String),
  pausedInstalls: Schema.Int,
});

export const ResumedAppDeliveriesSchema = Schema.Struct({ resumed: Schema.Int });

export const AppRuntimeLogsSchema = Schema.Array(AppRuntimeLogEntrySchema);

export const AppRollbackSchema = Schema.Struct({
  versionId: Schema.String,
  versionNumber: Schema.Int,
  installsUpdated: Schema.Int,
  installsAwaitingReconsent: Schema.Int,
});

export const ListAppDeliveriesPayload = Schema.Struct({
  appId: AppIdSchema,
  status: Schema.optional(AppDeliveryStatusSchema),
  cursor: Schema.optional(AppIdSchema),
});

export const AppDeliveryPayload = Schema.Struct({
  appId: AppIdSchema,
  deliveryId: AppIdSchema,
});

export const ReadAppRuntimeLogsPayload = Schema.Struct({
  appId: AppIdSchema,
  limit: Schema.optional(Schema.Int.pipe(Schema.between(1, APP_RUNTIME_LOGS_MAX))),
});

export const RollbackAppVersionPayload = Schema.Struct({
  appId: AppIdSchema,
  versionId: AppIdSchema,
});
