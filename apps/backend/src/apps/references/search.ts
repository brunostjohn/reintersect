import type { SearchIntegrationReferencesPayload } from "./schemas";
import { AppReferences } from "@reintersect/effect/services";
import { Effect } from "effect";
import { dbFailure, requireAppsAccess } from "#apps/registry/access";
import {
  AppReferenceAppNotInstalledError,
  AppReferenceKindNotSearchableError,
  AppReferenceSearchUnavailableError,
} from "./errors";
import { INTEGRATION_REFERENCE_SEARCH_LIMIT } from "./schemas";

export const searchIntegrationReferences = Effect.fn("appReferences.searchIntegrationReferences")(
  function* ({ appId, kind, query, limit }: typeof SearchIntegrationReferencesPayload.Type) {
    const references = yield* AppReferences;

    const current = yield* requireAppsAccess;
    const items = yield* references
      .search({
        organizationId: current.org.id,
        memberId: current.member.id,
        appId,
        kind,
        query,
        limit: limit ?? INTEGRATION_REFERENCE_SEARCH_LIMIT,
      })
      .pipe(
        Effect.catchTags({
          PrismaConnectionError: dbFailure("Failed to read the installed apps"),
          IntegrationReferenceAppNotInstalledError: () =>
            new AppReferenceAppNotInstalledError({ appId }),
          IntegrationReferenceKindNotSearchableError: () =>
            new AppReferenceKindNotSearchableError({ appId, kind }),
          IntegrationReferenceSearchUnavailableError: ({ reason }) =>
            Effect.logWarning("An app could not answer a reference search", {
              appId,
              kind,
              reason,
            }).pipe(Effect.zipRight(new AppReferenceSearchUnavailableError({ appId }))),
        }),
      );

    return { items };
  },
);
