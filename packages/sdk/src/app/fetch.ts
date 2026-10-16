import type { AppSpec, WaitUntil } from "./specTypes";
import {
  Array,
  Cause,
  ConfigProvider,
  Duration,
  Effect,
  ExecutionStrategy,
  Exit,
  Function,
  Layer,
  Option,
  Predicate,
  pipe,
  Record,
  Scope,
} from "effect";
import { ReintersectAppConfigurationError } from "./errors";
import { makeInstallTokens } from "./installTokens";
import { makeDeliveryDedupe } from "./lifecycle";
import { appRootOf } from "./paths";
import { errorResponse, jsonResponse } from "./responses";
import { serveRequest } from "./serve";

export type ServicesProvider = (effect: Effect.Effect<Response>) => Effect.Effect<Response>;

const configProviderOf = (env: unknown) =>
  pipe(
    Option.liftPredicate(env, Predicate.isRecord),
    Option.map((bindings) =>
      ConfigProvider.fromMap(
        new Map(
          Array.filterMap(Record.toEntries(bindings), ([key, value]) =>
            typeof value === "string" ? Option.some([key, value] as const) : Option.none(),
          ),
        ),
      ),
    ),
    Option.match({
      onNone: () => ConfigProvider.fromEnv(),
      onSome: (bindings) => ConfigProvider.orElse(bindings, () => ConfigProvider.fromEnv()),
    }),
  );

const detached: WaitUntil = (task) => {
  Effect.runFork(
    Effect.tryPromise(async () => await task).pipe(
      Effect.catchAll((error) => Effect.logError("A waitUntil task failed", error.cause)),
    ),
  );
};

const waitUntilOf = (context: unknown): WaitUntil => {
  const waitUntil = Predicate.hasProperty(context, "waitUntil") ? context.waitUntil : undefined;

  return Predicate.isFunction(waitUntil)
    ? (task) => waitUntil.call(context, Promise.resolve(task))
    : detached;
};

const internalError = () =>
  jsonResponse(500, { error: { code: "internal_error", message: "The app failed unexpectedly." } });

const servicesFailed = (cause: Cause.Cause<unknown>) =>
  Effect.logError("The app's services failed to start", cause).pipe(
    Effect.as(
      errorResponse(
        new ReintersectAppConfigurationError({
          message: "The app's services failed to start.",
          variable: "services",
        }),
      ),
    ),
  );

const buildServices = (layer: Layer.Layer<unknown, unknown>, scope: Scope.Scope) =>
  Effect.flatMap(Scope.fork(scope, ExecutionStrategy.sequential), (attempt) =>
    Layer.buildWithScope(layer, attempt).pipe(
      Effect.onError((cause) => Scope.close(attempt, Exit.failCause(cause))),
    ),
  );

const cachedServices = (layer: Layer.Layer<unknown, unknown>) =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;

    const [services, invalidate] = yield* Effect.cachedInvalidateWithTTL(
      buildServices(layer, scope),
      Duration.infinity,
    );

    return ((effect) =>
      Effect.matchCauseEffect(services, {
        onFailure: (cause) =>
          Cause.isInterruptedOnly(cause)
            ? Effect.interrupt
            : Effect.zipRight(invalidate, servicesFailed(cause)),
        onSuccess: (context) => Effect.provide(effect, context),
      })) satisfies ServicesProvider;
  });

export const provideAppServices = (spec: AppSpec) =>
  Option.match(Option.fromNullable(spec.services), {
    onNone: () => Effect.succeed<ServicesProvider>(Function.identity),
    onSome: cachedServices,
  });

export const makeFetch = (app: AppSpec) => {
  const dedupe = Effect.runSync(makeDeliveryDedupe);
  const installTokens = Effect.runSync(makeInstallTokens);
  const withServices = Effect.runSync(
    Effect.flatMap(Scope.make(), (scope) => Scope.extend(provideAppServices(app), scope)),
  );
  const root = appRootOf(app.options);

  return (request: Request, env?: unknown, context?: unknown): Promise<Response> =>
    serveRequest(
      { app, dedupe, installTokens, root, waitUntil: waitUntilOf(context) },
      request,
    ).pipe(
      withServices,
      Effect.catchAllDefect((defect) =>
        Effect.logError("Reintersect app failed unexpectedly", defect).pipe(
          Effect.as(internalError()),
        ),
      ),
      Effect.withConfigProvider(configProviderOf(env)),
      (program) => Effect.runPromise(program, { signal: request.signal }),
    );
};
