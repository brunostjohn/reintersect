import type { ActionFeedbackOptions } from "@reintersect/ui";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";

export interface CopyFeedbackLabels {
  readonly label: string;
  readonly errorToast?: string;
}

export const copyFeedbackOptions = ({ label, errorToast }: CopyFeedbackLabels) =>
  ({
    completedDuration: Duration.millis(1200),
    runningDelay: Duration.millis(50),
    runningMinDuration: Duration.millis(250),
    showFailedState: true,
    tooltips: {
      running: m.agents_activity_message_copying(),
      completed: m.common_status_copied_exclaim(),
      idle: label,
      failed: m.common_feedback_copy_failed_try_again(),
      errorToast,
    },
  }) satisfies ActionFeedbackOptions;
