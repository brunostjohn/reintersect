import { HttpApiEndpoint, HttpApiGroup } from "@effect/platform";
import { ReintersectAppPathSchema } from "./deploy";
import { ReintersectAppIconsUploadError } from "./deployErrorUnions";
import { ReintersectAppIconSchema, ReintersectAppUploadIconPayloadSchema } from "./icon";
import { ReintersectAppDeveloperMiddleware } from "./server";

export const ReintersectAppIconsApi = HttpApiGroup.make("icons").add(
  HttpApiEndpoint.post("upload", "/v0/apps/:appId/icons")
    .setPath(ReintersectAppPathSchema)
    .setPayload(ReintersectAppUploadIconPayloadSchema)
    .addSuccess(ReintersectAppIconSchema)
    .addError(ReintersectAppIconsUploadError)
    .middleware(ReintersectAppDeveloperMiddleware),
);
