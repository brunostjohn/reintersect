import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type {
  ReintersectClientConfigOptions,
  ReintersectEffectClientOptions,
  ReintersectResolvedClientOptions,
} from "./types";
import { FetchHttpClient } from "@effect/platform";
import { Config, Effect, Either, Layer, Redacted } from "effect";
import { DEFAULT_BASE_URL, resolveReintersectClientOptions } from "./clientConfig";
import { makeReintersectService } from "./clientService";
import { Reintersect } from "./service";

const DEFAULT_API_KEY_CONFIG = Config.redacted("REINTERSECT_API_KEY");
const DEFAULT_BASE_URL_CONFIG = Config.string("REINTERSECT_BASE_URL").pipe(
  Config.withDefault(DEFAULT_BASE_URL),
);

const resolvedOptions = (options: ReintersectEffectClientOptions) =>
  Either.match(resolveReintersectClientOptions(options), {
    onLeft: Effect.fail,
    onRight: Effect.succeed,
  });

export const makeReintersectLayer = (
  options: ReintersectResolvedClientOptions,
  family: ReintersectRenderFamily = "async",
) => {
  const httpClientLayer = FetchHttpClient.layer.pipe(
    Layer.provide(Layer.succeed(FetchHttpClient.Fetch, options.fetch)),
  );
  return Layer.scoped(Reintersect, makeReintersectService(options, family)).pipe(
    Layer.provide(httpClientLayer),
  );
};

const layerConfig = (options: ReintersectClientConfigOptions = {}) =>
  Layer.unwrapEffect(
    Effect.gen(function* () {
      const apiKey = Redacted.value(yield* options.apiKey ?? DEFAULT_API_KEY_CONFIG);
      const baseUrl = yield* options.baseUrl ?? DEFAULT_BASE_URL_CONFIG;

      return yield* resolvedOptions({
        apiKey,
        baseUrl,
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      }).pipe(
        Effect.map((resolved: ReintersectResolvedClientOptions) =>
          makeReintersectLayer(resolved, "effect"),
        ),
      );
    }),
  );

const layer = (options: ReintersectEffectClientOptions = {}) =>
  layerConfig({
    ...(options.apiKey === undefined
      ? {}
      : { apiKey: Config.succeed(Redacted.make(options.apiKey)) }),
    ...(options.baseUrl === undefined ? {} : { baseUrl: Config.succeed(String(options.baseUrl)) }),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });

/** Layer constructors for the Effect-native Reintersect client. */
export interface ReintersectClient {
  /**
   * Builds a client layer from plain values, with environment-variable fallbacks.
   *
   * @example
   * ```ts
   * const configured = program.pipe(
   *   Effect.provide(ReintersectClient.layer({ apiKey: "rei_…" })),
   * );
   * ```
   */
  readonly layer: typeof layer;
  /** Builds a client layer from Effect Config values. */
  readonly layerConfig: typeof layerConfig;
}

/** Layer constructors for the Effect-native Reintersect client. */
export const ReintersectClient: ReintersectClient = { layer, layerConfig };
export { Reintersect } from "./service";
