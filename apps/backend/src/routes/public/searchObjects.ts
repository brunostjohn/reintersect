import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  ReintersectAppApi,
  ReintersectAppSearchObjectsRemoveError,
  ReintersectAppSearchObjectsUpsertError,
} from "@reintersect/api/apps";
import { Effect } from "effect";
import { sanitizeAppApiFailures } from "#public/apps/failures";
import { removeAppSearchObject, upsertAppSearchObject } from "#public/apps/searchObjects";

export const ReintersectAppSearchObjectsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "searchObjects",
  (handlers) =>
    handlers
      .handle("upsert", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          upsertAppSearchObject({ principal, payload }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppSearchObjectsUpsertError)),
      )
      .handle("remove", ({ path }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          removeAppSearchObject({ principal, path }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppSearchObjectsRemoveError)),
      ),
);
