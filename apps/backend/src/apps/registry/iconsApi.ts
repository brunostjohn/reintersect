import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { uploadAppCodeIcon } from "./codeIcon";

export const ReintersectAppIconsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "icons",
  (handlers) =>
    handlers.handle("upload", ({ path, payload }) =>
      uploadAppCodeIcon({ appId: path.appId, iconPath: payload.icon.path }),
    ),
);
