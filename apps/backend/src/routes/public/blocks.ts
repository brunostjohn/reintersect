import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  CurrentReintersectAppPrincipal,
  ReintersectAppApi,
  ReintersectAppBlocksGetError,
  ReintersectAppBlocksInsertError,
  ReintersectAppBlocksQueryError,
  ReintersectAppBlocksReplaceStateError,
  ReintersectAppBlocksRevalidateError,
  ReintersectAppBlocksUpdateError,
  ReintersectAppBlocksUpdateWhereError,
} from "@reintersect/api/apps";
import { Effect } from "effect";
import { insertAppBlock } from "#public/apps/blockInsert";
import { queryAppBlocks, updateAppBlocksWhere } from "#public/apps/blockQueries";
import { getAppBlock, revalidateAppBlock, updateAppBlock } from "#public/apps/blocks";
import { sanitizeAppApiFailures } from "#public/apps/failures";

export const ReintersectAppBlocksApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "blocks",
  (handlers) =>
    handlers
      .handle("insert", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          insertAppBlock({ principal, payload }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksInsertError)),
      )
      .handle("query", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          queryAppBlocks({ principal, payload }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksQueryError)),
      )
      .handle("updateWhere", ({ payload }) =>
        Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
          updateAppBlocksWhere({ principal, payload }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksUpdateWhereError)),
      )
      .handle("get", ({ path }) =>
        Effect.flatMap(CurrentReintersectAppPrincipal, (principal) =>
          getAppBlock({ principal, blockId: path.blockId }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksGetError)),
      )
      .handle("update", ({ path, payload }) =>
        Effect.flatMap(CurrentReintersectAppPrincipal, (principal) =>
          updateAppBlock({ principal, blockId: path.blockId, payload, mode: "merge" }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksUpdateError)),
      )
      .handle("replaceState", ({ path, payload }) =>
        Effect.flatMap(CurrentReintersectAppPrincipal, (principal) =>
          updateAppBlock({ principal, blockId: path.blockId, payload, mode: "replace" }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksReplaceStateError)),
      )
      .handle("revalidate", ({ path }) =>
        Effect.flatMap(CurrentReintersectAppPrincipal, (principal) =>
          revalidateAppBlock({ principal, blockId: path.blockId }),
        ).pipe(sanitizeAppApiFailures(ReintersectAppBlocksRevalidateError)),
      ),
);
