import { HttpApiEndpoint, HttpApiGroup } from "@effect/platform";
import {
  ReintersectAppCheckTreesError,
  ReintersectAppCheckTreesPayloadSchema,
  ReintersectAppCheckTreesResultSchema,
} from "./checkTrees";
import {
  ReintersectCliCredentialSchema,
  ReintersectCliDeviceSchema,
  ReintersectCliDeviceTokenPayloadSchema,
  ReintersectCliPollDeviceError,
  ReintersectCliSessionError,
  ReintersectCliSessionSchema,
  ReintersectCliStartDeviceError,
  ReintersectCliStartDevicePayloadSchema,
} from "./cli";
import { ReintersectAppPathSchema } from "./deploy";
import {
  ReintersectAppDevAppSchema,
  ReintersectAppDevSyncError,
  ReintersectAppDevSyncPayloadSchema,
  ReintersectAppDevSyncUrlParamsSchema,
} from "./devApps";
import {
  ReintersectAppLogPageSchema,
  ReintersectAppLogsListError,
  ReintersectAppLogsUrlParamsSchema,
} from "./logs";
import { ReintersectAppDeveloperMiddleware } from "./server";

export const ReintersectCliApi = HttpApiGroup.make("cli")
  .add(
    HttpApiEndpoint.post("startDevice", "/v0/cli/device")
      .setPayload(ReintersectCliStartDevicePayloadSchema)
      .addSuccess(ReintersectCliDeviceSchema)
      .addError(ReintersectCliStartDeviceError),
  )
  .add(
    HttpApiEndpoint.post("pollDevice", "/v0/cli/device/token")
      .setPayload(ReintersectCliDeviceTokenPayloadSchema)
      .addSuccess(ReintersectCliCredentialSchema)
      .addError(ReintersectCliPollDeviceError),
  )
  .add(
    HttpApiEndpoint.get("session", "/v0/cli/session")
      .addSuccess(ReintersectCliSessionSchema)
      .addError(ReintersectCliSessionError)
      .middleware(ReintersectAppDeveloperMiddleware),
  );

export const ReintersectAppDevAppsApi = HttpApiGroup.make("devApps").add(
  HttpApiEndpoint.put("sync", "/v0/apps/dev")
    .setUrlParams(ReintersectAppDevSyncUrlParamsSchema)
    .setPayload(ReintersectAppDevSyncPayloadSchema)
    .addSuccess(ReintersectAppDevAppSchema)
    .addError(ReintersectAppDevSyncError)
    .middleware(ReintersectAppDeveloperMiddleware),
);

export const ReintersectAppCheckApi = HttpApiGroup.make("check").add(
  HttpApiEndpoint.post("trees", "/v0/apps/check/trees")
    .setPayload(ReintersectAppCheckTreesPayloadSchema)
    .addSuccess(ReintersectAppCheckTreesResultSchema)
    .addError(ReintersectAppCheckTreesError)
    .middleware(ReintersectAppDeveloperMiddleware),
);

export const ReintersectAppLogsApi = HttpApiGroup.make("logs").add(
  HttpApiEndpoint.get("list", "/v0/apps/:appId/logs")
    .setPath(ReintersectAppPathSchema)
    .setUrlParams(ReintersectAppLogsUrlParamsSchema)
    .addSuccess(ReintersectAppLogPageSchema)
    .addError(ReintersectAppLogsListError)
    .middleware(ReintersectAppDeveloperMiddleware),
);
