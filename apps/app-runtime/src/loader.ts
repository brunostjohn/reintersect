import type { ReintersectAppPreviewTarget } from "@reintersect/api/apps/runtime";
import type { EgressParams } from "#target";
import type { InvocationLimits, LimitedEntrypointOptions } from "#types";
import { Effect, Either, Encoding, HashMap, Option, Ref, Runtime } from "effect";
import { BackendCallbacks } from "#callbacks";
import { AppBundleInvalid, AppUnavailable } from "#errors";
import { type BackendEnv, ExecutionCtx, RuntimeEnv } from "#platform";

interface PreviewBundleOptions {
  readonly target: ReintersectAppPreviewTarget;
  readonly limits: InvocationLimits;
  readonly outbound: EgressParams;
  readonly request: Request;
}

interface PreviewCodeOptions extends PreviewBundleOptions {
  readonly loaderId: string;
}

type PreviewRequirements = RuntimeEnv | BackendEnv | ExecutionCtx | BackendCallbacks;

const APP_MODULE = "app.js";
const APP_COMPATIBILITY_FLAGS = ["nodejs_compat"];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class PreviewLoads extends Effect.Service<PreviewLoads>()("AppRuntime/PreviewLoads", {
  effect: Effect.map(Ref.make(HashMap.empty<string, number>()), (failures) => ({
    workerId: (loaderId: string) =>
      Effect.map(Ref.get(failures), (failed) =>
        Option.match(HashMap.get(failed, loaderId), {
          onNone: () => loaderId,
          onSome: (attempt) => `${loaderId}:${attempt}`,
        }),
      ),
    failed: (loaderId: string) =>
      Ref.update(
        failures,
        HashMap.modifyAt(loaderId, (attempt) =>
          Option.some(Option.getOrElse(attempt, () => 0) + 1),
        ),
      ),
  })),
}) {}

const sha256Hex = (data: ArrayBuffer | Uint8Array) =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", data)).pipe(
    Effect.map((digest) => Encoding.encodeHex(new Uint8Array(digest))),
  );

const previewLoaderId = (target: ReintersectAppPreviewTarget) =>
  sha256Hex(
    encoder.encode(
      JSON.stringify([
        target.installId,
        target.versionId,
        target.compatibilityDate,
        target.envDigest,
        target.egressHosts,
      ]),
    ),
  ).pipe(Effect.map((isolate) => `${target.appId}:${target.bundleSha}:${isolate}`));

const previewCode = Effect.fn("appRuntime.previewCode")(function* ({
  target,
  outbound,
  loaderId,
}: PreviewCodeOptions) {
  const env = yield* RuntimeEnv;
  const context = yield* ExecutionCtx;
  const callbacks = yield* BackendCallbacks;

  const bundle = yield* Effect.tryPromise({
    try: () => env.APP_BUNDLES.get(`${target.bundleSha}.mjs`),
    catch: () => new AppBundleInvalid({ reason: "Unreadable" }),
  }).pipe(
    Effect.flatMap((found) =>
      Either.fromOption(
        Option.fromNullable(found),
        () => new AppBundleInvalid({ reason: "Missing" }),
      ),
    ),
  );
  const bytes = yield* Effect.tryPromise({
    try: () => bundle.arrayBuffer(),
    catch: () => new AppBundleInvalid({ reason: "Unreadable" }),
  });

  const digest = yield* sha256Hex(bytes);

  if (digest !== target.bundleSha) return yield* new AppBundleInvalid({ reason: "DigestMismatch" });

  const appEnv = yield* callbacks.previewEnv({
    previewId: target.previewId,
    appId: target.appId,
    installId: target.installId,
  });

  return {
    compatibilityDate: target.compatibilityDate,
    compatibilityFlags: APP_COMPATIBILITY_FLAGS,
    mainModule: APP_MODULE,
    modules: { [APP_MODULE]: { js: decoder.decode(bytes) } },
    env: appEnv,
    globalOutbound: context.exports.Egress({ props: outbound }),
    tails: [
      context.exports.AppTail({
        props: {
          appId: target.appId,
          installId: target.installId,
          versionId: target.versionId,
          scriptName: loaderId,
        },
      }),
    ],
  };
});

export const invokePreviewBundle = Effect.fn("appRuntime.previewBundle")(function* (
  options: PreviewBundleOptions,
) {
  const env = yield* RuntimeEnv;
  const loads = yield* PreviewLoads;
  const runtime = yield* Effect.runtime<PreviewRequirements>();

  const loaderId = yield* previewLoaderId(options.target);
  const workerId = yield* loads.workerId(loaderId);
  const worker = env.LOADER.get(workerId, () =>
    previewCode({ ...options, loaderId }).pipe(
      Effect.tapError((error) =>
        Effect.logError("Preview bundle failed to load", {
          appId: options.target.appId,
          previewId: options.target.previewId,
          error: error._tag,
        }).pipe(Effect.zipRight(loads.failed(loaderId))),
      ),
      Runtime.runPromise(runtime),
    ),
  );
  const entrypoint: LimitedEntrypointOptions = { limits: options.limits };

  return yield* Effect.tryPromise({
    try: () => worker.getEntrypoint(undefined, entrypoint).fetch(options.request),
    catch: () => new AppUnavailable(),
  });
});
