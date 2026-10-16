import type { PrismaService } from "@reintersect/database";
import type { ConnectedToolExecuteCatalogService } from "#services/connectedTools/execute/types";
import type { MeilisearchService } from "#services/meilisearch";
import type { RedisClientService } from "#services/redis";
import type { ConnectorCatalogComposio } from "./catalogComposio";
import { Effect, Layer } from "effect";
import { ConnectedToolExecuteCatalog } from "#services/connectedTools/execute/catalogAccess";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import { readRunnableScope } from "./catalogAccess";
import { removeConnectorTool, setConnectorToolVersion } from "./catalogHeal";
import { resolveConnectedTool } from "./catalogResolve";
import { suggestRunnableSlugs } from "./catalogSuggest";
import { recordConnectorAuthFailure } from "./health";

type CatalogRequirements =
  | ConnectorCatalogComposio
  | MeilisearchService
  | PrismaService
  | RedisClientService;

export const ConnectedToolCatalogLive = Layer.effect(
  ConnectedToolExecuteCatalog,
  Effect.gen(function* () {
    const context = yield* Effect.context<CatalogRequirements>();

    return {
      resolve: (slug, actor) => resolveConnectedTool({ actor, slug }).pipe(Effect.provide(context)),
      suggest: (slug, actor) =>
        readRunnableScope({ actor, mode: "attended" }).pipe(
          Effect.flatMap((scope) => suggestRunnableSlugs({ scope, slug })),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not suggest connected tools", { cause }).pipe(
              Effect.as<ReadonlyArray<string>>([]),
            ),
          ),
          Effect.provide(context),
        ),
      removeTool: (ref) =>
        removeConnectorTool(ref).pipe(
          logAndIgnoreFailure({ label: "Could not remove a connected tool from the catalog" }),
          Effect.provide(context),
        ),
      updateToolVersion: (ref, version) =>
        setConnectorToolVersion({ ref, version }).pipe(
          logAndIgnoreFailure({
            label: "Could not update a connected tool version in the catalog",
          }),
          Effect.provide(context),
        ),
      recordConnectionFailure: (failure) =>
        recordConnectorAuthFailure(failure).pipe(
          logAndIgnoreFailure({ label: "Could not record a connected tool connection failure" }),
          Effect.provide(context),
        ),
    } satisfies ConnectedToolExecuteCatalogService;
  }),
);
