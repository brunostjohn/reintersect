import type {
  PreviewAuthorizationKey,
  PreviewAuthorizeOptions,
  SettledAuthorization,
} from "#types";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import {
  type PreviewAuthorizationRequest,
  PreviewAuthorizationResponse,
} from "@reintersect/effect/previewUrls";
import { Clock, Data, Duration, Effect, HashMap, Option, Ref } from "effect";
import { PreviewControlUnavailable } from "#errors";
import { WorkerEnv } from "#platform";

const SETTLED_AUTHORIZATION_CAPACITY = 1000;
const SETTLED_AUTHORIZATION_TTL = Duration.seconds(5);

const authorizationKey = (
  env: CloudflareBindings,
  { publicUrl, origin, purpose, session }: PreviewAuthorizeOptions,
) =>
  Data.struct({
    backendUrl: env.PREVIEW_PROXY_BACKEND_URL,
    serviceSecret: env.PREVIEW_PROXY_SERVICE_SECRET,
    cookie: Option.getOrNull(session),
    hostname: publicUrl.hostname,
    origin: Option.getOrNull(origin),
    purpose,
  });

export class PreviewControl extends Effect.Service<PreviewControl>()(
  "PreviewProxy/PreviewControl",
  {
    effect: Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
      const answers = yield* Ref.make(
        HashMap.empty<PreviewAuthorizationKey, SettledAuthorization>(),
      );

      const request = Effect.fn("preview.control.request")((key: PreviewAuthorizationKey) =>
        HttpClientRequest.post(new URL("/internal/previews/authorize", key.backendUrl)).pipe(
          HttpClientRequest.bearerToken(key.serviceSecret),
          HttpClientRequest.setHeaders(key.cookie === null ? {} : { cookie: key.cookie }),
          HttpClientRequest.bodyUnsafeJson({
            hostname: key.hostname,
            origin: key.origin,
            purpose: key.purpose,
          } satisfies PreviewAuthorizationRequest),
          client.execute,
          Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
          Effect.flatMap(
            HttpClientResponse.schemaBodyJson(PreviewAuthorizationResponse, {
              onExcessProperty: "error",
            }),
          ),
          Effect.timeout("10 seconds"),
          Effect.catchTags({
            RequestError: () => new PreviewControlUnavailable(),
            ResponseError: () => new PreviewControlUnavailable(),
            ParseError: () => new PreviewControlUnavailable(),
            TimeoutException: () => new PreviewControlUnavailable(),
          }),
        ),
      );

      const settledFor = (key: PreviewAuthorizationKey) =>
        Effect.all([Ref.get(answers), Clock.currentTimeMillis]).pipe(
          Effect.map(([entries, now]) =>
            HashMap.get(entries, key).pipe(
              Option.filter(({ expiresAt }) => expiresAt > now),
              Option.map(({ response }) => response),
            ),
          ),
        );

      const remember = (key: PreviewAuthorizationKey, response: PreviewAuthorizationResponse) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) =>
            Ref.update(answers, (entries) => {
              const live = HashMap.filter(entries, ({ expiresAt }) => expiresAt > now);

              return HashMap.size(live) < SETTLED_AUTHORIZATION_CAPACITY
                ? HashMap.set(live, key, {
                    response,
                    expiresAt: now + Duration.toMillis(SETTLED_AUTHORIZATION_TTL),
                  })
                : live;
            }),
          ),
        );

      return {
        settled: Effect.fn("preview.control.settled")(function* (options: PreviewAuthorizeOptions) {
          const env = yield* WorkerEnv;

          return yield* settledFor(authorizationKey(env, options));
        }),
        authorize: Effect.fn("preview.authorize")(function* (options: PreviewAuthorizeOptions) {
          const env = yield* WorkerEnv;

          const key = authorizationKey(env, options);
          const settled = yield* settledFor(key);

          if (Option.isSome(settled)) return settled.value;

          const response = yield* request(key);

          yield* Effect.when(remember(key, response), () => response.status === "authorized");

          return response;
        }),
      };
    }),
  },
) {}
