import type { HttpClientError } from "@effect/platform";
import type {
  ReintersectAppEgressCredentialsRequest,
  ReintersectAppInboundLookup,
  ReintersectAppInboundTarget,
  ReintersectAppPreviewEnvRequest,
  ReintersectAppRuntimeCallbackEndpoint,
  ReintersectAppRuntimeTailEntry,
  ReintersectAppVersionEnvRequest,
} from "@reintersect/api/apps/runtime";
import type { ParseResult } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import {
  REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX,
  ReintersectAppEgressCredentialsSchema,
  ReintersectAppInboundTargetSchema,
  ReintersectAppRuntimeEnvSchema,
} from "@reintersect/api/apps/runtime";
import { Clock, Duration, Effect, Encoding, Option } from "effect";
import { BackendUnavailable } from "#errors";
import { BackendEnv } from "#platform";
import { importHmacKey, signedHeaders } from "#signature";

const CALLBACK_TIMEOUT = Duration.seconds(5);

const encoder = new TextEncoder();

interface CallOptions<A> {
  readonly endpoint: ReintersectAppRuntimeCallbackEndpoint;
  readonly payload: unknown;
  readonly read: (
    response: HttpClientResponse.HttpClientResponse,
  ) => Effect.Effect<A, HttpClientError.ResponseError | ParseResult.ParseError>;
}

export class BackendCallbacks extends Effect.Service<BackendCallbacks>()(
  "AppRuntime/BackendCallbacks",
  {
    effect: Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;

      const send = Effect.fn("appRuntime.callback.send")(function* (
        endpoint: ReintersectAppRuntimeCallbackEndpoint,
        payload: unknown,
      ) {
        const env = yield* BackendEnv;

        const url = new URL(
          `${REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX}/${endpoint}`,
          env.APP_RUNTIME_BACKEND_URL,
        );
        const body = JSON.stringify(payload);
        const nowMs = yield* Clock.currentTimeMillis;
        const key = yield* importHmacKey("APP_RUNTIME_CALLBACK_KEY", env.APP_RUNTIME_CALLBACK_KEY);
        const digest = yield* Effect.promise(() =>
          crypto.subtle.digest("SHA-256", encoder.encode(body)),
        );
        const headers = yield* signedHeaders(key, {
          method: "POST",
          path: `${url.pathname}${url.search}`,
          webhookId: `msg_${crypto.randomUUID()}`,
          timestamp: `${Math.floor(nowMs / 1000)}`,
          target: `sha256=${Encoding.encodeBase64Url(new Uint8Array(digest))}`,
        });

        return yield* HttpClientRequest.post(url).pipe(
          HttpClientRequest.setHeaders(headers),
          HttpClientRequest.bodyText(body, "application/json"),
          client.execute,
          Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
        );
      });

      const call = <A>({ endpoint, payload, read }: CallOptions<A>) =>
        send(endpoint, payload).pipe(
          Effect.flatMap(read),
          Effect.timeout(CALLBACK_TIMEOUT),
          Effect.catchTags({
            RequestError: () => new BackendUnavailable({ endpoint }),
            ResponseError: () => new BackendUnavailable({ endpoint }),
            ParseError: () => new BackendUnavailable({ endpoint }),
            TimeoutException: () => new BackendUnavailable({ endpoint }),
          }),
          Effect.withSpan("appRuntime.callback", { attributes: { endpoint } }),
        );

      return {
        egressCredentials: (request: ReintersectAppEgressCredentialsRequest) =>
          call({
            endpoint: "egress-credentials",
            payload: request,
            read: (response) =>
              HttpClientResponse.filterStatusOk(response).pipe(
                Effect.flatMap(
                  HttpClientResponse.schemaBodyJson(ReintersectAppEgressCredentialsSchema),
                ),
              ),
          }),
        logs: (entries: ReadonlyArray<ReintersectAppRuntimeTailEntry>) =>
          call({
            endpoint: "logs",
            payload: { entries },
            read: (response) => Effect.asVoid(HttpClientResponse.filterStatusOk(response)),
          }),
        inboundTarget: (lookup: ReintersectAppInboundLookup) =>
          call({
            endpoint: "inbound-target",
            payload: lookup,
            read: (response) =>
              Effect.if(response.status === 404, {
                onTrue: () => Effect.succeed(Option.none<ReintersectAppInboundTarget>()),
                onFalse: () =>
                  HttpClientResponse.filterStatusOk(response).pipe(
                    Effect.flatMap(
                      HttpClientResponse.schemaBodyJson(ReintersectAppInboundTargetSchema),
                    ),
                    Effect.asSome,
                  ),
              }),
          }),
        previewEnv: (request: ReintersectAppPreviewEnvRequest) =>
          call({
            endpoint: "preview-env",
            payload: request,
            read: (response) =>
              HttpClientResponse.filterStatusOk(response).pipe(
                Effect.flatMap(HttpClientResponse.schemaBodyJson(ReintersectAppRuntimeEnvSchema)),
                Effect.map(({ env }) => env),
              ),
          }),
        versionEnv: (request: ReintersectAppVersionEnvRequest) =>
          call({
            endpoint: "version-env",
            payload: request,
            read: (response) =>
              HttpClientResponse.filterStatusOk(response).pipe(
                Effect.flatMap(HttpClientResponse.schemaBodyJson(ReintersectAppRuntimeEnvSchema)),
                Effect.map(({ env }) => env),
              ),
          }),
      };
    }),
  },
) {}
