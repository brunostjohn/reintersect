import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { Effect, Schema } from "effect";
import { renderFacehashPng } from "#facehash/facehash";

class FacehashRenderError extends Schema.TaggedError<FacehashRenderError>()("FacehashRenderError", {
  message: Schema.String,
  originalError: Schema.optional(Schema.Unknown),
}) {}

const PNG_SUFFIX = ".png";

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

export const FacehashAvatar = HttpLayerRouter.route(
  "GET",
  "/facehash/:file",
  Effect.fn("facehash.route")(
    function* () {
      const { file = "" } = yield* HttpLayerRouter.params;
      const id = file.slice(0, -PNG_SUFFIX.length);
      if (!file.endsWith(PNG_SUFFIX) || id.length === 0) {
        return HttpServerResponse.empty({ status: 404 });
      }

      const { initials } = yield* HttpServerRequest.ParsedSearchParams;

      const png = yield* Effect.try({
        try: () =>
          renderFacehashPng({
            id,
            initials: typeof initials === "string" ? initials : undefined,
          }),
        catch: (error) =>
          new FacehashRenderError({
            message: "Failed to render facehash PNG",
            originalError: error,
          }),
      });

      return HttpServerResponse.uint8Array(png, {
        contentType: "image/png",
        headers: { "cache-control": IMMUTABLE_CACHE_CONTROL },
      });
    },
    Effect.onError((e) => Effect.logError("Failed to handle facehash.route", { cause: e })),
  ),
);
