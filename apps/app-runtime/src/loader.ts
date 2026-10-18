import type { ReintersectAppRuntimeBundle } from "@reintersect/api/apps/runtime";
import type { BackendCallbacks } from "#callbacks";
import type { BackendUnavailable, RuntimeKeyMalformed } from "#errors";
import type { EgressParams } from "#target";
import type { InvocationLimits, LimitedEntrypointOptions } from "#types";
import { Effect, Either, Encoding, HashMap, Option, Ref, Runtime } from "effect";
import { AppBundleInvalid, AppUnavailable } from "#errors";
import { type BackendEnv, ExecutionCtx, RuntimeEnv } from "#platform";

export interface BundleTarget {
  readonly appId: string;
  readonly installId: string | null;
  readonly versionId: string;
  readonly egressHosts: ReadonlyArray<string>;
  readonly bundle: ReintersectAppRuntimeBundle;
}

export type BundleEnv = Effect.Effect<
  Readonly<Record<string, string>>,
  BackendUnavailable | RuntimeKeyMalformed,
  BackendCallbacks | BackendEnv
>;

interface InvokeBundleOptions {
  readonly target: BundleTarget;
  readonly env: BundleEnv;
  readonly limits: InvocationLimits;
  readonly outbound: EgressParams;
  readonly request: Request;
}

interface BundleCodeOptions extends InvokeBundleOptions {
  readonly loaderId: string;
}

type BundleRequirements = RuntimeEnv | BackendEnv | ExecutionCtx | BackendCallbacks;

const APP_MODULE = "app.js";
const APP_COMPATIBILITY_FLAGS = ["nodejs_compat"];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class BundleLoads extends Effect.Service<BundleLoads>()("AppRuntime/BundleLoads", {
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

const bundleLoaderId = ({ appId, installId, versionId, egressHosts, bundle }: BundleTarget) =>
  sha256Hex(
    encoder.encode(
      JSON.stringify([
        installId,
        versionId,
        bundle.compatibilityDate,
        bundle.envDigest,
        egressHosts,
      ]),
    ),
  ).pipe(Effect.map((isolate) => `${appId}:${bundle.bundleSha}:${isolate}`));

const bundleCode = Effect.fn("appRuntime.bundleCode")(function* ({
  target,
  env: loadEnv,
  outbound,
  loaderId,
}: BundleCodeOptions) {
  const env = yield* RuntimeEnv;
  const context = yield* ExecutionCtx;

  const { bundleSha, compatibilityDate } = target.bundle;
  const stored = yield* Effect.tryPromise({
    try: () => env.APP_BUNDLES.get(`${bundleSha}.mjs`),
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
    try: () => stored.arrayBuffer(),
    catch: () => new AppBundleInvalid({ reason: "Unreadable" }),
  });

  const digest = yield* sha256Hex(bytes);

  if (digest !== bundleSha) return yield* new AppBundleInvalid({ reason: "DigestMismatch" });

  const appEnv = yield* loadEnv;

  return {
    compatibilityDate,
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

export const invokeBundle = Effect.fn("appRuntime.bundle")(function* (
  options: InvokeBundleOptions,
) {
  const env = yield* RuntimeEnv;
  const loads = yield* BundleLoads;
  const runtime = yield* Effect.runtime<BundleRequirements>();

  const loaderId = yield* bundleLoaderId(options.target);
  const workerId = yield* loads.workerId(loaderId);
  const worker = env.LOADER.get(workerId, () =>
    bundleCode({ ...options, loaderId }).pipe(
      Effect.tapError((error) =>
        Effect.logError("App bundle failed to load", {
          appId: options.target.appId,
          versionId: options.target.versionId,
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
