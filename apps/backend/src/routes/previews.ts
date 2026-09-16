import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  PREVIEW_CONTROL_CONTRACT_VERSION,
  PreviewAuthorizationRequest,
} from "@reintersect/effect/previewUrls";
import { Config, Effect, Option } from "effect";
import { authorizePreview } from "#previews/authorize";
import { previewConfiguration, previewServiceAuthorized } from "#previews/configuration";

const PRIVATE_HEADERS = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
declare const COMMIT_SHORT_SHA: string;

export const PreviewRoutes = [
  HttpLayerRouter.route(
    "POST",
    "/internal/previews/authorize",
    Effect.fn("preview.control.route")(function* (request) {
      const authorized = yield* previewServiceAuthorized(request.headers.authorization);

      if (!authorized) return HttpServerResponse.empty({ status: 401, headers: PRIVATE_HEADERS });

      const input = yield* HttpServerRequest.schemaBodyJson(PreviewAuthorizationRequest, {
        onExcessProperty: "error",
      }).pipe(Effect.option);

      if (Option.isNone(input))
        return HttpServerResponse.empty({ status: 400, headers: PRIVATE_HEADERS });

      const result = yield* authorizePreview(input.value, request.headers);

      return yield* HttpServerResponse.json(result, { headers: PRIVATE_HEADERS });
    }),
  ),
  HttpLayerRouter.route(
    "GET",
    "/internal/previews/ready",
    Effect.fn("preview.ready.route")(function* (request) {
      const authorized = yield* previewServiceAuthorized(request.headers.authorization);
      const releaseSha = typeof COMMIT_SHORT_SHA === "undefined" ? "" : COMMIT_SHORT_SHA;
      const configuration = yield* previewConfiguration;

      if (!authorized) return HttpServerResponse.empty({ status: 401, headers: PRIVATE_HEADERS });
      if (!(/^[a-f0-9]{40}$/u.test(releaseSha) && configuration.root)) {
        return HttpServerResponse.empty({ status: 503, headers: PRIVATE_HEADERS });
      }

      return yield* HttpServerResponse.json(
        {
          releaseSha,
          contractVersion: PREVIEW_CONTROL_CONTRACT_VERSION,
        },
        { headers: PRIVATE_HEADERS },
      );
    }),
  ),
  HttpLayerRouter.route(
    "GET",
    "/internal/previews/registry",
    Effect.fn("preview.registry.route")(function* (request) {
      const db = yield* PrismaService;
      const configuration = yield* previewConfiguration;
      const stage = yield* Config.string("APP_STAGE").pipe(Config.withDefault(""));
      const authorized = yield* previewServiceAuthorized(request.headers.authorization);

      if (!authorized || stage !== "local-dev") {
        return HttpServerResponse.empty({ status: 404, headers: PRIVATE_HEADERS });
      }

      const previews = yield* db.memberAgentConversationCodingPreview.findMany({
        where: { hostname: { endsWith: `.${configuration.root}` } },
        select: { hostname: true },
      });

      return yield* HttpServerResponse.json(
        {
          hostnames: previews.map(({ hostname }) => hostname),
        },
        { headers: PRIVATE_HEADERS },
      );
    }),
  ),
];
