import { HttpLayerRouter } from "@effect/platform";
import {
  REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX,
  ReintersectAppEgressCredentialsRequestSchema,
  ReintersectAppInboundLookupSchema,
  ReintersectAppPreviewEnvRequestSchema,
  ReintersectAppRuntimeLogsRequestSchema,
  ReintersectAppVersionEnvRequestSchema,
} from "@reintersect/api/apps/runtime";
import { AppDispatchSigner, AppRuntimeLogs, AppTokenIssuer } from "@reintersect/effect/services";
import { Context, Effect, Layer, Option } from "effect";
import {
  callbackJson,
  callbackStatus,
  readAppRuntimeCallback,
  rejectedCallback,
} from "./callbackRequest";
import { issueEgressCredentials } from "./egressCredentials";
import { resolveInboundTarget } from "./inboundTarget";
import { loadPreviewEnv } from "./previewEnv";
import { loadVersionEnv } from "./versionEnv";

const found = <A>(result: Option.Option<A>) =>
  Option.match(result, {
    onNone: () => Effect.succeed(callbackStatus(404)),
    onSome: callbackJson,
  });

const unavailable = () => Effect.succeed(callbackStatus(503));

export const AppRuntimeCallbackRoutes = HttpLayerRouter.addAll(
  Effect.gen(function* () {
    const signer = yield* AppDispatchSigner;
    const issuer = yield* AppTokenIssuer;
    const logs = yield* AppRuntimeLogs;

    const services = Context.make(AppDispatchSigner, signer).pipe(
      Context.add(AppTokenIssuer, issuer),
    );

    return [
      HttpLayerRouter.route(
        "POST",
        `${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/egress-credentials`,
        (request) =>
          readAppRuntimeCallback(request, ReintersectAppEgressCredentialsRequestSchema).pipe(
            Effect.flatMap(issueEgressCredentials),
            Effect.flatMap(found),
            Effect.catchTags({
              AppRuntimeCallbackRejectedError: rejectedCallback,
              PrismaConnectionError: unavailable,
            }),
            Effect.provide(services),
          ),
      ),
      HttpLayerRouter.route("POST", `${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/logs`, (request) =>
        readAppRuntimeCallback(request, ReintersectAppRuntimeLogsRequestSchema).pipe(
          Effect.flatMap(({ entries }) => logs.append(entries)),
          Effect.as(callbackStatus(204)),
          Effect.catchTags({
            AppRuntimeCallbackRejectedError: rejectedCallback,
            RedisError: unavailable,
          }),
          Effect.provide(services),
        ),
      ),
      HttpLayerRouter.route(
        "POST",
        `${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/inbound-target`,
        (request) =>
          readAppRuntimeCallback(request, ReintersectAppInboundLookupSchema).pipe(
            Effect.flatMap(resolveInboundTarget),
            Effect.flatMap(found),
            Effect.catchTags({
              AppRuntimeCallbackRejectedError: rejectedCallback,
              PrismaConnectionError: unavailable,
              AppRuntimeEnvUnavailableError: unavailable,
            }),
            Effect.provide(services),
          ),
      ),
      HttpLayerRouter.route(
        "POST",
        `${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/preview-env`,
        (request) =>
          readAppRuntimeCallback(request, ReintersectAppPreviewEnvRequestSchema).pipe(
            Effect.flatMap(loadPreviewEnv),
            Effect.flatMap(found),
            Effect.catchTags({
              AppRuntimeCallbackRejectedError: rejectedCallback,
              PrismaConnectionError: unavailable,
              AppRuntimeEnvUnavailableError: unavailable,
            }),
            Effect.provide(services),
          ),
      ),
      HttpLayerRouter.route(
        "POST",
        `${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/version-env`,
        (request) =>
          readAppRuntimeCallback(request, ReintersectAppVersionEnvRequestSchema).pipe(
            Effect.flatMap(loadVersionEnv),
            Effect.flatMap(found),
            Effect.catchTags({
              AppRuntimeCallbackRejectedError: rejectedCallback,
              PrismaConnectionError: unavailable,
              AppRuntimeEnvUnavailableError: unavailable,
            }),
            Effect.provide(services),
          ),
      ),
    ];
  }),
).pipe(
  Layer.provide(Layer.mergeAll(AppDispatchSigner.Default, AppTokenIssuer.Default)),
  Layer.catchAll((error) =>
    Layer.effectDiscard(Effect.logError("App runtime callbacks disabled at boot", { error })),
  ),
);
