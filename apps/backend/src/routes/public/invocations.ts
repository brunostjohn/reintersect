import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  ReintersectAppApi,
  ReintersectAppInvocationsRespondError,
  ReintersectAppInvocationsUpdateError,
} from "@reintersect/api/apps";
import { Effect } from "effect";
import { sanitizeAppApiFailures } from "#public/apps/failures";
import { respondToAppInvocation } from "#public/apps/invocationRespond";
import { updateAppInvocation } from "#public/apps/invocationUpdate";

export const ReintersectAppInvocationsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "invocations",
  (handlers) =>
    handlers
      .handle("respond", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          respondToAppInvocation({ principal, payload }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppInvocationsRespondError)),
      )
      .handle("update", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          updateAppInvocation({ principal, payload }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppInvocationsUpdateError)),
      ),
);
