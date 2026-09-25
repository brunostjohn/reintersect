import type { ReintersectAssetSource, ReintersectMimeType } from "@reintersect/jsx";
import type { Effect, ManagedRuntime } from "effect";
import type { ReintersectFetch } from "./operationTypes";

export interface ReintersectPendingAsset {
  readonly kind: "file" | "image";
  readonly name: string;
  readonly path: ReadonlyArray<number | string>;
  readonly source: ReintersectAssetSource;
  readonly type: ReintersectMimeType;
}

export interface ReintersectUploadedAsset {
  readonly id: string;
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
}

export interface ReintersectResolvedClientOptions {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly fetch: ReintersectFetch;
}

export interface ReintersectResolvedStreamOptions {
  readonly fetch: ReintersectFetch;
  readonly url: string;
}

export interface RunEffectResultOptions<A, E> {
  readonly effect: Effect.Effect<A, E>;
  readonly signal?: AbortSignal | undefined;
}

export interface RunPromiseResultOptions<R, LayerError, A, E> {
  readonly effect: Effect.Effect<A, E, R>;
  readonly runtime: ManagedRuntime.ManagedRuntime<R, LayerError>;
  readonly signal?: AbortSignal;
}
