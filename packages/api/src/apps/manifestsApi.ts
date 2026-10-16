import { HttpApiEndpoint, HttpApiGroup } from "@effect/platform";
import {
  ReintersectAppPathSchema,
  ReintersectAppSyncManifestPayloadSchema,
  ReintersectAppVersionSchema,
} from "./deploy";
import { ReintersectAppManifestsSyncError } from "./deployErrorUnions";
import {
  ReintersectAppManifestsGetError,
  ReintersectAppManifestUrlParamsSchema,
  ReintersectAppPublishedManifestSchema,
} from "./publishedManifest";
import { ReintersectAppDeveloperMiddleware } from "./server";

export const ReintersectAppManifestsApi = HttpApiGroup.make("manifests")
  .add(
    HttpApiEndpoint.put("sync", "/v0/apps/:appId/manifest")
      .setPath(ReintersectAppPathSchema)
      .setPayload(ReintersectAppSyncManifestPayloadSchema)
      .addSuccess(ReintersectAppVersionSchema)
      .addError(ReintersectAppManifestsSyncError)
      .middleware(ReintersectAppDeveloperMiddleware),
  )
  .add(
    HttpApiEndpoint.get("get", "/v0/apps/:appId/manifest")
      .setPath(ReintersectAppPathSchema)
      .setUrlParams(ReintersectAppManifestUrlParamsSchema)
      .addSuccess(ReintersectAppPublishedManifestSchema)
      .addError(ReintersectAppManifestsGetError)
      .middleware(ReintersectAppDeveloperMiddleware),
  );
