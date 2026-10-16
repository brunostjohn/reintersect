import type { AppDelivery } from "@reintersect/database/generatedClient";
import type { AppDeliveryContext } from "@reintersect/effect/services";
import { Context, Data, Duration, type Effect, type FiberMap, Schema } from "effect";

export const APP_DELIVERY_POLL_INTERVAL = Duration.seconds(5);

export const APP_DELIVERY_FAILURE_BACKOFF = Duration.seconds(5);

export const APP_DELIVERY_ATTEMPT_LEASE = Duration.minutes(2);

export const APP_DELIVERY_LANE_BATCH = 50;

export const APP_DELIVERY_LANE_CONCURRENCY = 8;

export const APP_DELIVERY_LANE_SELECTION_LIMIT = 200;

export const APP_LIFECYCLE_MAX_ATTEMPTS = 20;

export const APP_LIFECYCLE_RETRY_BASE = Duration.minutes(1);

export const APP_LIFECYCLE_RETRY_CAP = Duration.hours(6);

export const APP_DELIVERY_DISABLE_AFTER = Duration.days(3);

export const APP_DELIVERY_GONE_STATUS = 410;

export const AppDeliveriesDisabledReason = Schema.Literal("gone", "sustained_failure");
export type AppDeliveriesDisabledReason = typeof AppDeliveriesDisabledReason.Type;

export interface AppDeliveriesDisabledNotice {
  readonly installId: string;
  readonly reason: AppDeliveriesDisabledReason;
  readonly disabledAt: Date;
}

export class AppDeliveryNotices extends Context.Tag(
  "@reintersect/background-jobs/apps/AppDeliveryNotices",
)<
  AppDeliveryNotices,
  { readonly deliveriesDisabled: (notice: AppDeliveriesDisabledNotice) => Effect.Effect<void> }
>() {}

export type AppLaneHaltReason = "inactive" | "retryable" | "disabled";

export type AppLaneOutcome = Data.TaggedEnum<{
  drained: { readonly processed: number };
  halted: { readonly processed: number; readonly reason: AppLaneHaltReason };
}>;

export const AppLaneOutcome = Data.taggedEnum<AppLaneOutcome>();

export interface AppLaneRow {
  readonly context: AppDeliveryContext;
  readonly delivery: AppDelivery;
  readonly attempts: number;
  readonly now: Date;
}

export interface AppDeliveryAttempt {
  readonly responseStatus: number | null;
  readonly latencyMs: number;
  readonly finishedAt: Date;
}

export interface AppLaneRunner {
  readonly lanes: FiberMap.FiberMap<string, void, never>;
  readonly permits: Effect.Semaphore;
}
