import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
// import { oAuthDiscoveryMetadata, oAuthProtectedResourceMetadata } from "better-auth/plugins";
import { Effect } from "effect";
import { auth } from "@/auth";
// import { mcp } from "@/mcp";
import { registry } from "@/rivet";

export const BetterAuth = HttpLayerRouter.route(
  "*",
  "/auth/*",
  Effect.fn("better-auth.route")(
    function* (request) {
      const webReq = yield* HttpServerRequest.toWeb(request);
      const betterAuthRes = yield* Effect.promise(async () => await auth.handler(webReq));

      return HttpServerResponse.fromWeb(betterAuthRes);
    },
    Effect.onError((e) => Effect.logError("Failed to handle better-auth.route", { cause: e })),
  ),
);

// export const OAuthAuthorizationServer = HttpLayerRouter.route(
//   "*",
//   "/.well-known/oauth-authorization-server",
//   Effect.fn("oauth-authorization-server.route")(
//     function* (request) {
//       const webReq = yield* HttpServerRequest.toWeb(request);
//       const oauthAuthorizationServerRes = yield* Effect.promise(
//         async () => await oAuthDiscoveryMetadata(auth)(webReq),
//       );
//       return HttpServerResponse.fromWeb(oauthAuthorizationServerRes);
//     },
//     Effect.onError((e) =>
//       Effect.logError("Failed to handle oauth-authorization-server.route", { cause: e }),
//     ),
//   ),
// );

// export const OAuthProtectedResource = HttpLayerRouter.route(
//   "*",
//   "/.well-known/oauth-protected-resource",
//   Effect.fn("oauth-protected-resource.route")(
//     function* (request) {
//       const webReq = yield* HttpServerRequest.toWeb(request);
//       const oauthProtectedResourceRes = yield* Effect.promise(
//         async () => await oAuthProtectedResourceMetadata(auth)(webReq),
//       );
//       return HttpServerResponse.fromWeb(oauthProtectedResourceRes);
//     },
//     Effect.onError((e) =>
//       Effect.logError("Failed to handle oauth-protected-resource.route", { cause: e }),
//     ),
//   ),
// );

// export const MCP = HttpLayerRouter.route(
//   "*",
//   "/mcp/*",
//   Effect.fn("mcp.route")(
//     function* (request) {
//       const webReq = yield* HttpServerRequest.toWeb(request);
//       const mcpRes = yield* Effect.promise(async () => await mcp(webReq));
//       return HttpServerResponse.fromWeb(mcpRes);
//     },
//     Effect.onError((e) => Effect.logError("Failed to handle mcp.route", { cause: e })),
//   ),
// );

// export const MCPRoot = HttpLayerRouter.route(
//   "*",
//   "/mcp",
//   Effect.fn("mcp-root.route")(
//     function* (request) {
//       const webReq = yield* HttpServerRequest.toWeb(request);
//       const mcpRootRes = yield* Effect.promise(async () => await mcp(webReq));
//       return HttpServerResponse.fromWeb(mcpRootRes);
//     },
//     Effect.onError((e) => Effect.logError("Failed to handle mcp-root.route", { cause: e })),
//   ),
// );

export const RivetRoot = HttpLayerRouter.route(
  "*",
  "/rivet",
  Effect.fn("rivet-root.route")(
    function* (request) {
      const webReq = yield* HttpServerRequest.toWeb(request);
      const transformedReq = yield* Effect.sync(
        () =>
          new Request(webReq.url.replace("/rivet", "/"), {
            method: webReq.method,
            keepalive: webReq.keepalive,
            headers: webReq.headers,
            body: webReq.body,
            redirect: webReq.redirect,
            integrity: webReq.integrity,
            signal: null,
            credentials: webReq.credentials,
            mode: webReq.mode,
            referrer: webReq.referrer,
            referrerPolicy: webReq.referrerPolicy,
          }),
      );
      const rivetRootRes = yield* Effect.promise(
        async () => await registry.handler(transformedReq),
      );
      return HttpServerResponse.fromWeb(rivetRootRes);
    },
    Effect.onError((e) => Effect.logError("Failed to handle rivet-root.route", { cause: e })),
  ),
);

export const Rivet = HttpLayerRouter.route(
  "*",
  "/rivet/*",
  Effect.fn("rivet.route")(
    function* (request) {
      const webReq = yield* HttpServerRequest.toWeb(request);
      const transformedReq = yield* Effect.sync(
        () =>
          new Request(webReq.url.replace("/rivet", "/"), {
            method: webReq.method,
            keepalive: webReq.keepalive,
            headers: webReq.headers,
            body: webReq.body,
            redirect: webReq.redirect,
            integrity: webReq.integrity,
            signal: null,
            credentials: webReq.credentials,
            mode: webReq.mode,
            referrer: webReq.referrer,
            referrerPolicy: webReq.referrerPolicy,
          }),
      );
      const rivetRes = yield* Effect.promise(async () => await registry.handler(transformedReq));
      return HttpServerResponse.fromWeb(rivetRes);
    },
    Effect.onError((e) => Effect.logError("Failed to handle rivet.route", { cause: e })),
  ),
);

export const Health = HttpLayerRouter.route(
  "*",
  "/healthz",
  Effect.fn("health.route")(
    function* () {
      yield* Effect.logTrace("health.route");

      return HttpServerResponse.raw("OK");
    },
    Effect.onError((e) => Effect.logError("Failed to handle health.route", { cause: e })),
  ),
);
