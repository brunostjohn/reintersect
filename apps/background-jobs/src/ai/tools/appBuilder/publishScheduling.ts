import type { Effect } from "effect";
import type { AddJobError, AddNotificationError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export interface NotifyPublishAdminsOptions {
  readonly requestId: string;
  readonly actorId: string;
}

export interface AppPublishSchedulingService {
  readonly notifyAdmins: (
    options: NotifyPublishAdminsOptions,
  ) => Effect.Effect<void, AddNotificationError>;
  readonly clearSuperseded: (
    requestIds: ReadonlyArray<string>,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class AppPublishScheduling extends Context.Tag(
  "@reintersect/background-jobs/AppPublishScheduling",
)<AppPublishScheduling, AppPublishSchedulingService>() {}
