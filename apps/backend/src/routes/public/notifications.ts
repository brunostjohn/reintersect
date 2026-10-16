import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  ReintersectAppApi,
  ReintersectAppNotificationsSendError,
} from "@reintersect/api/apps";
import { Effect } from "effect";
import { sanitizeAppApiFailures } from "#public/apps/failures";
import { sendAppNotification } from "#public/apps/notifications";

export const ReintersectAppNotificationsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "notifications",
  (handlers) =>
    handlers.handle("send", ({ payload }) =>
      Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
        sendAppNotification({ principal, payload }),
      ).pipe(sanitizeAppApiFailures(ReintersectAppNotificationsSendError)),
    ),
);
