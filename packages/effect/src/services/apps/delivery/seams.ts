import type { AppDevRelayService, AppHostedRoutesService } from "./types";
import { Context, Effect, Layer } from "effect";
import { AppDevServerOfflineError, AppHostedRuntimeUnavailableError } from "./errors";

export class AppDevRelay extends Context.Tag("@reintersect/effect/AppDevRelay")<
  AppDevRelay,
  AppDevRelayService
>() {}

export const AppDevRelayOffline = Layer.succeed(AppDevRelay, {
  deliver: ({ installId }) => Effect.fail(new AppDevServerOfflineError({ installId })),
});

export class AppHostedRoutes extends Context.Tag("@reintersect/effect/AppHostedRoutes")<
  AppHostedRoutes,
  AppHostedRoutesService
>() {}

export const AppHostedRoutesUnavailable = Layer.succeed(AppHostedRoutes, {
  resolve: ({ app }) => Effect.fail(new AppHostedRuntimeUnavailableError({ appId: app.id })),
});
