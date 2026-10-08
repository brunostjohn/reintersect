import { FetchHttpClient } from "@effect/platform";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import { Layer } from "effect";
import { productHeaders, withProductHeader } from "$lib/product";

export const httpProtocol = (url: string) =>
  RpcClient.layerProtocolHttp({ url, transformClient: withProductHeader }).pipe(
    Layer.provide([
      FetchHttpClient.layer.pipe(
        Layer.provide(
          Layer.succeed(FetchHttpClient.RequestInit, {
            credentials: "include",
            headers: productHeaders(),
          }),
        ),
      ),
      RpcSerialization.layerNdjson,
    ]),
  );
