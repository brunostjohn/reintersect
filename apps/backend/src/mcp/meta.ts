import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { oAuthProtectedResourceMetadata } from "better-auth/plugins";
import { Effect } from "effect";
import { auth } from "#auth/index";

const protectedResourceRoute = (path: HttpLayerRouter.PathInput) =>
  HttpLayerRouter.route(
    "*",
    path,
    Effect.fn("mcp.protectedResourceMetadata.route")(
      function* (request) {
        const webRequest = yield* HttpServerRequest.toWeb(request);

        const response = yield* Effect.promise(
          async () => await oAuthProtectedResourceMetadata(auth)(webRequest),
        );

        return HttpServerResponse.fromWeb(response);
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle mcp.protectedResourceMetadata.route", { cause: e }),
      ),
    ),
  );

export const ProtectedResourceMetadata = protectedResourceRoute(
  "/.well-known/oauth-protected-resource",
);

export const AuthProtectedResourceMetadata = protectedResourceRoute(
  "/.well-known/oauth-protected-resource/auth",
);

export const McpProtectedResourceMetadata = protectedResourceRoute(
  "/.well-known/oauth-protected-resource/mcp",
);
