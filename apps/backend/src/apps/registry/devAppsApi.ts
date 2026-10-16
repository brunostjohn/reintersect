import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi, ReintersectAppDevSlugUnavailableError } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { Effect } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { syncDevApp } from "./devAppSync";

const storageUnavailable = () =>
  Effect.fail(
    new ReintersectApiServiceUnavailableError(
      reintersectApiErrorFields("App storage is temporarily unavailable."),
    ),
  );

export const ReintersectAppDevAppsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "devApps",
  (handlers) =>
    handlers.handle("sync", ({ payload, urlParams }) =>
      syncDevApp({
        manifest: payload.manifest,
        revealSigningSecret: urlParams.reveal === "signing-secret",
      }).pipe(
        Effect.catchTags({
          DbError: storageUnavailable,
          AppSecretStorageError: () =>
            Effect.fail(internalError("The dev app credentials could not be prepared.")),
          AppNotInstallableError: () =>
            Effect.fail(internalError("The dev install could not be prepared.")),
          AppSlugUnavailableError: ({ slug }) =>
            Effect.fail(
              new ReintersectAppDevSlugUnavailableError({
                ...reintersectApiErrorFields(
                  `The dev app address "${slug}" is already taken. Change the app slug and try again.`,
                  ["manifest", "slug"],
                ),
                slug,
              }),
            ),
        }),
      ),
    ),
);
