import type { BackendBindings } from "#types";
import { connect } from "cloudflare:sockets";
import { FetchHttpClient } from "@effect/platform";
import { Context, Data, Layer } from "effect";

/** @effect-leakable-service */
export class RuntimeEnv extends Context.Tag("AppRuntime/RuntimeEnv")<
  RuntimeEnv,
  CloudflareBindings
>() {}

/** @effect-leakable-service */
export class BackendEnv extends Context.Tag("AppRuntime/BackendEnv")<
  BackendEnv,
  BackendBindings
>() {}

export class ExecutionCtx extends Context.Tag("AppRuntime/ExecutionCtx")<
  ExecutionCtx,
  ExecutionContext
>() {}

export class Sockets extends Context.Tag("AppRuntime/Sockets")<
  Sockets,
  { readonly connect: typeof connect }
>() {}

export const NativeSockets = Layer.succeed(Sockets, { connect });

export const NativeTransport = Layer.mergeAll(
  FetchHttpClient.layer,
  Layer.succeed(FetchHttpClient.Fetch, (input, init) => globalThis.fetch(input, init)),
);

export const backendBindingsOf = (env: BackendBindings) =>
  Data.struct({
    APP_RUNTIME_BACKEND_URL: env.APP_RUNTIME_BACKEND_URL,
    APP_RUNTIME_CALLBACK_KEY: env.APP_RUNTIME_CALLBACK_KEY,
  });
