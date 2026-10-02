import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export interface ScheduleHarnessBackupOptions {
  readonly conversationId: string;
  readonly turnId: string;
}

export interface HarnessBackupSchedulingService {
  readonly scheduleBackup: (
    options: ScheduleHarnessBackupOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class HarnessBackupScheduling extends Context.Tag(
  "@reintersect/background-jobs/HarnessBackupScheduling",
)<HarnessBackupScheduling, HarnessBackupSchedulingService>() {}
