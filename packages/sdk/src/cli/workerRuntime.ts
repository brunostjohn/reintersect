import type * as MiniflareModule from "miniflare";
import type { LocalRequest, LocalResponse } from "./localApp";
import { Array, Context, Effect, Either, Layer, Order, Runtime, type Scope } from "effect";
import { REINTERSECT_COMPATIBILITY_DATE, REINTERSECT_COMPATIBILITY_FLAGS } from "./constants";
import { CliLocalAppError, type CliMissingDependencyError } from "./errors";
import { NodePlatform } from "./nodePlatform";

export interface OutboundRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: ReadonlyArray<readonly [string, string]>;
}

export interface OutboundDenial {
  readonly status: number;
  readonly body: unknown;
}

export interface WorkerScript {
  readonly scriptPath: string;
  readonly bindings: Readonly<Record<string, string>>;
  readonly outbound: (
    request: OutboundRequest,
  ) => Effect.Effect<Either.Either<OutboundRequest, OutboundDenial>>;
}

export interface WorkerApp {
  readonly compatibilityDate: string;
  readonly dispatch: (request: LocalRequest) => Effect.Effect<LocalResponse, CliLocalAppError>;
  readonly reload: (script: WorkerScript) => Effect.Effect<void, CliLocalAppError>;
}

export interface WorkerRuntimeShape {
  readonly start: (
    script: WorkerScript,
  ) => Effect.Effect<WorkerApp, CliLocalAppError | CliMissingDependencyError, Scope.Scope>;
}

export class WorkerRuntime extends Context.Tag("@reintersect/sdk/cli/WorkerRuntime")<
  WorkerRuntime,
  WorkerRuntimeShape
>() {}

type Miniflare = typeof MiniflareModule;

const LOCAL_ORIGIN = "http://localhost";

const BODYLESS_METHODS = ["GET", "HEAD"];

const failed = (cause: unknown) =>
  new CliLocalAppError({ detail: cause instanceof Error ? cause.message : String(cause) });

const jsonResponse = (miniflare: Miniflare, { status, body }: OutboundDenial) =>
  new miniflare.Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const forward = (
  miniflare: Miniflare,
  request: MiniflareModule.Request,
  outgoing: OutboundRequest,
) =>
  Effect.tryPromise({
    try: (signal) =>
      miniflare.fetch(outgoing.url, {
        method: outgoing.method,
        headers: Array.map(outgoing.headers, ([name, value]) => [name, value]),
        redirect: "manual",
        signal,
        ...(Array.contains(BODYLESS_METHODS, outgoing.method)
          ? {}
          : { body: request.body, duplex: "half" as const }),
      }),
    catch: () => jsonResponse(miniflare, { status: 502, body: { error: "egress_failed" } }),
  }).pipe(Effect.merge);

const outboundService =
  (miniflare: Miniflare, runtime: Runtime.Runtime<never>, script: WorkerScript) =>
  (request: MiniflareModule.Request) =>
    script
      .outbound({ url: request.url, method: request.method, headers: [...request.headers] })
      .pipe(
        Effect.flatMap(
          Either.match({
            onLeft: (denial) => Effect.succeed(jsonResponse(miniflare, denial)),
            onRight: (outgoing) => forward(miniflare, request, outgoing),
          }),
        ),
        Runtime.runPromise(runtime),
      );

const compatibilityDateOf = (miniflare: Miniflare) =>
  Order.min(Order.string)(REINTERSECT_COMPATIBILITY_DATE, miniflare.supportedCompatibilityDate);

const optionsOf = (miniflare: Miniflare, runtime: Runtime.Runtime<never>, script: WorkerScript) =>
  ({
    modules: true,
    scriptPath: script.scriptPath,
    compatibilityDate: compatibilityDateOf(miniflare),
    compatibilityFlags: [...REINTERSECT_COMPATIBILITY_FLAGS],
    bindings: script.bindings,
    outboundService: outboundService(miniflare, runtime, script),
  }) satisfies MiniflareModule.MiniflareOptions;

export const WorkerRuntimeLive = Layer.effect(
  WorkerRuntime,
  Effect.gen(function* () {
    const platform = yield* NodePlatform;

    return {
      start: (script) =>
        Effect.gen(function* () {
          const miniflare = yield* platform.importPackage("miniflare");
          const runtime = yield* Effect.runtime<never>();

          const instance = yield* Effect.acquireRelease(
            Effect.tryPromise({
              try: async () => {
                const started = new miniflare.Miniflare(optionsOf(miniflare, runtime, script));

                await started.ready;

                return started;
              },
              catch: failed,
            }),
            (started) => Effect.promise(() => started.dispose()),
          );

          return {
            compatibilityDate: compatibilityDateOf(miniflare),
            dispatch: ({ method, path, headers, body }) =>
              Effect.tryPromise({
                try: async (): Promise<LocalResponse> => {
                  const response = await instance.dispatchFetch(`${LOCAL_ORIGIN}${path}`, {
                    method,
                    headers,
                    body,
                  });

                  return {
                    status: response.status,
                    headers: Object.fromEntries(response.headers),
                    body: await response.text(),
                  };
                },
                catch: failed,
              }),
            reload: (next) =>
              Effect.tryPromise({
                try: () => instance.setOptions(optionsOf(miniflare, runtime, next)),
                catch: failed,
              }),
          } satisfies WorkerApp;
        }),
    };
  }),
);
