import type { YieldWrap } from "effect/Utils";
import type { BlocksOf, BlocksRecord, BlocksRequire } from "#app/blockBase";
import type { Scope } from "#app/catalogTypes";
import type { NoEnv } from "#app/needsTypes";
import type {
  RouteContext,
  RouteDef,
  RouteMethod,
  RouteParams,
  ValidRoutePath,
} from "#app/routeTypes";
import type { RuntimeRouteContext } from "#app/specTypes";
import type { EffectScopedClient } from "./clientTypes";
import type {
  CheckEffectEnv,
  EffectEnvOf,
  EffectEnvRecord,
  EffectHandlerResult,
  EffectPieceMarks,
  EffectWaitUntil,
  YieldedErrors,
  YieldedServices,
} from "./types";
import { Effect } from "effect";
import { HandlerClients } from "#app/handlerClient";
import { defineRoute as defineStandardRoute } from "#app/route";
import { effectWaitUntil } from "./boundary";
import { markEffect, type RuntimeEffectHandler, redactSecrets, toEffect } from "./handler";
import { effectEnvSpec } from "./needs";

export interface EffectRouteContext<Params, Sc extends Scope, BR, Env>
  extends Omit<RouteContext<Params, Sc, BR, Env>, "reintersect" | "waitUntil"> {
  readonly reintersect: {
    readonly forInstall: (installId: string) => EffectScopedClient<Sc, BlocksOf<BR>>;
  };
  readonly waitUntil: EffectWaitUntil;
}

export interface EffectRouteDef<
  M extends RouteMethod,
  P extends string,
  Req extends string,
  EnvNeed,
  E,
  R,
> extends RouteDef<M, P, Req, EnvNeed>,
    EffectPieceMarks<E, R> {}

export interface DefineEffectRouteOptions<M, P extends string, Sc extends Scope, BR, E, Out> {
  readonly method: M;
  readonly path: ValidRoutePath<P>;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly blocks?: BR;
  readonly env?: E & CheckEffectEnv<E>;
  readonly handler: (context: EffectRouteContext<RouteParams<P>, Sc, BR, EffectEnvOf<E>>) => Out;
}

interface RuntimeEffectRouteOptions {
  readonly method: string;
  readonly path: string;
  readonly env?: EffectEnvRecord;
  readonly handler: RuntimeEffectHandler;
}

type StandardDefineRoute = (options: object) => object;

const effectRouteHandler = (handler: RuntimeEffectHandler) => (context: RuntimeRouteContext) =>
  Effect.flatMap(HandlerClients, (clients) =>
    toEffect(
      handler({
        request: context.request,
        url: context.url,
        params: context.params,
        env: redactSecrets(context.env),
        waitUntil: effectWaitUntil(context.waitUntil),
        reintersect: {
          forInstall: (installId: string) => clients.effect(context["~sessionFor"](installId)),
        },
      }),
    ),
  );

export function defineRoute<
  const M extends RouteMethod,
  const P extends string,
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  Err = never,
  Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  R = never,
  const E extends EffectEnvRecord = NoEnv,
>(
  options: DefineEffectRouteOptions<M, P, Sc, BR, E, EffectHandlerResult<Response, Err, R, Eff>>,
): EffectRouteDef<
  M,
  P,
  `scope:${Sc}` | BlocksRequire<BR>,
  EffectEnvOf<E>,
  Err | YieldedErrors<Eff>,
  R | YieldedServices<Eff>
>;
export function defineRoute(options: RuntimeEffectRouteOptions): object {
  const define = defineStandardRoute as StandardDefineRoute;
  const label = `Route ${options.method} ${options.path}`;

  if (typeof options.handler !== "function") throw new TypeError(`${label} needs a handler.`);
  return markEffect(
    define({
      ...options,
      env: effectEnvSpec(options.env, label),
      handler: effectRouteHandler(options.handler),
    }),
  );
}
