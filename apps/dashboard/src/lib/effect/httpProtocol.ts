import { FetchHttpClient } from "@effect/platform";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import { Layer } from "effect";

export const httpProtocol = (url: string) =>
  RpcClient.layerProtocolHttp({ url }).pipe(
    Layer.provide([
      FetchHttpClient.layer.pipe(
        Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
      ),
      RpcSerialization.layerNdjson,
    ]),
  );
