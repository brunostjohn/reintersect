import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { Effect } from "effect";

const MULTIPART_CONTENT_TYPE = "multipart/form-data";

const isEmptyMultipart = ({ headers }: HttpServerRequest.HttpServerRequest) =>
  headers["content-length"] === "0" &&
  (headers["content-type"] ?? "").toLowerCase().includes(MULTIPART_CONTENT_TYPE);

const emptyUploadResponse = HttpServerResponse.unsafeJson(
  { _tag: "BadRequestError", message: "The upload body is empty." },
  { status: 400 },
);

export const EmptyMultipartMiddleware = HttpLayerRouter.middleware((httpEffect) =>
  HttpServerRequest.HttpServerRequest.pipe(
    Effect.flatMap((request) =>
      Effect.if(isEmptyMultipart(request), {
        onTrue: () =>
          Effect.logWarning("Rejected an empty multipart upload").pipe(
            Effect.as(emptyUploadResponse),
          ),
        onFalse: () => httpEffect,
      }),
    ),
  ),
).layer;
