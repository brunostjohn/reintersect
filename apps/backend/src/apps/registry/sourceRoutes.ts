import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpLayerRouter,
} from "@effect/platform";
import { CodeStorageWhenConfigured } from "@reintersect/effect/services";
import { Layer, Schema } from "effect";
import { OrgMiddlewareLive } from "#middleware/index";
import { OrgMiddleware } from "#middleware/org/definition";
import { AppIdSchema } from "./schemas";
import { downloadAppSource } from "./sourceDownload";

export const APP_SOURCE_ARCHIVE_PATH = "/apps/:appId/source.tar.gz";

const RawResponse = Schema.Undefined.annotations({ jsonSchema: { type: "undefined" } });

const AppSourceGroup = HttpApiGroup.make("appSource").add(
  HttpApiEndpoint.get("download", APP_SOURCE_ARCHIVE_PATH)
    .setPath(Schema.Struct({ appId: AppIdSchema }))
    .addSuccess(RawResponse)
    .addError(HttpApiError.HttpApiDecodeError)
    .middleware(OrgMiddleware),
);

const AppSourceApi = HttpApi.make("AppSourceApi").add(AppSourceGroup);

const AppSourceApiLive = HttpApiBuilder.group(AppSourceApi, "appSource", (handlers) =>
  handlers.handle("download", ({ path }) => downloadAppSource(path.appId)),
).pipe(Layer.provide(Layer.mergeAll(OrgMiddlewareLive, CodeStorageWhenConfigured)));

export const AppSourceRoutes = HttpLayerRouter.addHttpApi(AppSourceApi).pipe(
  Layer.provide(AppSourceApiLive),
  Layer.fresh,
);
