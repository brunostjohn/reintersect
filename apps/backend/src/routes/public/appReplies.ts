import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  ReintersectAppApi,
  ReintersectAppRepliesCreateError,
} from "@reintersect/api/apps";
import { Effect } from "effect";
import { createAppReply } from "#public/apps/appReplies";
import { sanitizeAppApiFailures } from "#public/apps/failures";

export const ReintersectAppRepliesApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "replies",
  (handlers) =>
    handlers.handle("create", ({ payload }) =>
      Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
        createAppReply({ principal, payload }),
      ).pipe(sanitizeAppApiFailures(ReintersectAppRepliesCreateError)),
    ),
);
