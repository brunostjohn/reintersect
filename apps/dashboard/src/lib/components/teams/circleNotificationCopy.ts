import type { TeamNotificationMode } from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";

export interface CircleNotificationModeCopy {
  readonly value: TeamNotificationMode;
  readonly title: string;
  readonly description: string;
}

export const CIRCLE_NOTIFICATION_MODES: ReadonlyArray<CircleNotificationModeCopy> = [
  {
    value: "all",
    title: m.circles_notification_mode_all_title(),
    description: m.circles_notification_mode_all_description(),
  },
  {
    value: "relevant",
    title: m.circles_notification_mode_relevant_title(),
    description: m.circles_notification_mode_relevant_description(),
  },
];
