import { m } from "@reintersect/copy/messages";
import { useActionFeedback } from "@reintersect/ui/useActionFeedback";
import { Duration } from "effect";

export const COPY_FEEDBACK_DURATION = Duration.millis(1500);

export const useCopyFeedback = (label: () => string) =>
  useActionFeedback(() => ({
    tooltips: {
      idle: label(),
      running: label(),
      completed: m.common_status_copied(),
      failed: m.common_feedback_copy_failed_try_again(),
    },
    runningMinDuration: Duration.zero,
    completedDuration: COPY_FEEDBACK_DURATION,
    failedDuration: COPY_FEEDBACK_DURATION,
    showFailedState: true,
  }));
