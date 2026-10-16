import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { loadPublishedManifest } from "#apps/tooling/publishedManifest";
import { syncAppManifest } from "./manifestSync";

export const ReintersectAppManifestsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "manifests",
  (handlers) =>
    handlers
      .handle("sync", ({ path, payload }) =>
        syncAppManifest({ appId: path.appId, manifest: payload.manifest, target: payload.target }),
      )
      .handle("get", ({ path, urlParams }) =>
        loadPublishedManifest({ appId: path.appId, target: urlParams.target }),
      ),
);
