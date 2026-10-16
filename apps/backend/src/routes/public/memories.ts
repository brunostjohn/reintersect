import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  ReintersectAppApi,
  ReintersectAppMemoriesCreateError,
} from "@reintersect/api/apps";
import { Effect } from "effect";
import { sanitizeAppApiFailures } from "#public/apps/failures";
import { createAppMemory } from "#public/apps/memories";

export const ReintersectAppMemoriesApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "memories",
  (handlers) =>
    handlers.handle("create", ({ payload }) =>
      Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
        createAppMemory({ principal, payload }),
      ).pipe(sanitizeAppApiFailures(ReintersectAppMemoriesCreateError)),
    ),
);
