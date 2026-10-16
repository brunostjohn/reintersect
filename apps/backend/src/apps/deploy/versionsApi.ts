import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { deployAppVersion } from "./upload";

export const ReintersectAppVersionsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "versions",
  (handlers) =>
    handlers.handle("upload", ({ path, payload }) =>
      deployAppVersion({
        appId: path.appId,
        manifest: payload.manifest,
        target: payload.target,
        compatDate: payload.compatDate,
        bundlePath: payload.bundle.path,
      }),
    ),
);
