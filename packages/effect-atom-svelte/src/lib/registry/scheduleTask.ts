import * as Scheduler from "scheduler";

/**
 * @since 1.0.0
 * @category context
 */
export const scheduleTask = (f: () => void): void => {
  Scheduler.unstable_scheduleCallback(Scheduler.unstable_LowPriority, f);
};
