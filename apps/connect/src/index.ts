import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { Effect, Layer, Logger, LogLevel } from "effect";

const HealthzLive = HttpLayerRouter.add(
  "GET",
  "/healthz",
  Effect.fn("healthz")(function* () {
    yield* Effect.logTrace("healthz");

    return HttpServerResponse.text("OK");
  }),
);

const AllRoutes = Layer.mergeAll(HealthzLive);

const Http = HttpLayerRouter.serve(AllRoutes).pipe(
  Layer.provide(
    BunHttpServer.layer({
      port: Number(process.env.STACK_CONNECT_PORT ?? process.env.PORT ?? 3002),
    }),
  ),
);

const AllLive = Layer.mergeAll(Http);

AllLive.pipe(
  Layer.launch,
  Logger.withMinimumLogLevel(LogLevel.Trace),
  Effect.scoped,
  BunRuntime.runMain,
);
