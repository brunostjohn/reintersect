import { HttpApiBuilder } from "@effect/platform";
import { CurrentReintersectAppInstall, ReintersectAppApi } from "@reintersect/api/apps";
import { Effect } from "effect";
import { pushIntegrationReference, revalidateIntegrationReference } from "#apps/references/push";

export const ReintersectAppReferencesApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "references",
  (handlers) =>
    handlers
      .handle("push", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          pushIntegrationReference({ principal, payload }),
        ),
      )
      .handle("revalidate", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          revalidateIntegrationReference({ principal, payload }),
        ),
      ),
);
