import type { TeamNotificationMode } from "@reintersect/zero/mutations";
import { getContext, setContext } from "svelte";

const CIRCLE_NOTIFICATION_STATE_CTX_KEY = "circleNotificationState";

interface CircleNotificationState {
  readonly notificationMode: TeamNotificationMode | undefined;
}

export const provideCircleNotificationState = (
  notificationMode: () => TeamNotificationMode | null | undefined,
) =>
  setContext<CircleNotificationState>(CIRCLE_NOTIFICATION_STATE_CTX_KEY, {
    get notificationMode() {
      const currentMode = notificationMode();
      if (currentMode === undefined) return undefined;

      return currentMode ?? "relevant";
    },
  });

export const useCircleNotificationState = () => {
  const notificationState = getContext<CircleNotificationState | undefined>(
    CIRCLE_NOTIFICATION_STATE_CTX_KEY,
  );
  if (notificationState === undefined) {
    throw new Error("Circle notification state is only available within TeamWrapper");
  }
  return notificationState;
};
