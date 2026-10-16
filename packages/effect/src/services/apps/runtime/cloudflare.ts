import type { AppRuntimeCloudflareOperation } from "./errors";
import type {
  DeleteAppScriptsOptions,
  GetAppBundleOptions,
  PutAppBundleOptions,
  PutAppScriptOptions,
} from "./types";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Config, type Duration, Effect, Match, Redacted, Schema } from "effect";
import {
  APP_RUNTIME_COMPATIBILITY_FLAGS,
  APP_RUNTIME_MAIN_MODULE,
  APP_RUNTIME_MODULE_CONTENT_TYPE,
  CLOUDFLARE_API_ORIGIN,
  CLOUDFLARE_READ_RETRY,
  CLOUDFLARE_READ_TIMEOUT,
  CLOUDFLARE_UPLOAD_TIMEOUT,
} from "./constants";
import {
  AppBundleNotFoundError,
  AppRuntimeCloudflareError,
  AppRuntimeConfigurationError,
} from "./errors";
import { appBundleKey } from "./target";

interface CloudflareCall {
  readonly operation: AppRuntimeCloudflareOperation;
  readonly timeout: Duration.Duration;
  readonly request: (accountUrl: string) => HttpClientRequest.HttpClientRequest;
}

const CloudflareEnvelopeSchema = Schema.Struct({ success: Schema.Boolean });

const BUNDLE_CONTENT_TYPE = "application/javascript";

const credentials = Effect.all({
  token: Config.redacted("CLOUDFLARE_APPS_API_TOKEN").pipe(
    Effect.mapError(
      () => new AppRuntimeConfigurationError({ variable: "CLOUDFLARE_APPS_API_TOKEN" }),
    ),
  ),
  accountId: Config.string("CLOUDFLARE_ACCOUNT_ID").pipe(
    Effect.mapError(() => new AppRuntimeConfigurationError({ variable: "CLOUDFLARE_ACCOUNT_ID" })),
  ),
});

const statusFailure = (status: number) =>
  Match.value(status).pipe(
    Match.when(401, () => "Unauthorized" as const),
    Match.when(403, () => "Forbidden" as const),
    Match.when(404, () => "NotFound" as const),
    Match.when(429, () => "RateLimited" as const),
    Match.when(
      (code) => code >= 500,
      () => "Unavailable" as const,
    ),
    Match.orElse(() => "Rejected" as const),
  );

const isTransient = (error: AppRuntimeCloudflareError | AppRuntimeConfigurationError) =>
  error._tag === "AppRuntimeCloudflareError" &&
  (error.reason === "RateLimited" ||
    error.reason === "Unavailable" ||
    error.reason === "Unreachable");

const scriptMetadata = (options: PutAppScriptOptions) => ({
  main_module: APP_RUNTIME_MAIN_MODULE,
  compatibility_date: options.compatibilityDate,
  compatibility_flags: [...APP_RUNTIME_COMPATIBILITY_FLAGS],
  bindings: Array.map(options.bindings, ({ name, value, secret }) => ({
    type: secret ? "secret_text" : "plain_text",
    name,
    text: Redacted.value(value),
  })),
  tags: [...options.tags],
  tail_consumers: [{ service: options.tailConsumer }],
});

const scriptForm = (options: PutAppScriptOptions) => {
  const form = new FormData();

  form.append(
    "metadata",
    new Blob([JSON.stringify(scriptMetadata(options))], { type: "application/json" }),
  );
  form.append(
    APP_RUNTIME_MAIN_MODULE,
    new Blob([Uint8Array.from(options.bundle)], { type: APP_RUNTIME_MODULE_CONTENT_TYPE }),
    APP_RUNTIME_MAIN_MODULE,
  );

  return form;
};

export class CloudflareAppsClient extends Effect.Service<CloudflareAppsClient>()(
  "@reintersect/effect/CloudflareAppsClient",
  {
    effect: Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const call = Effect.fn("cloudflareApps.call")(function* ({
        operation,
        timeout,
        request,
      }: CloudflareCall) {
        const { token, accountId } = yield* credentials;

        const unreachable = new AppRuntimeCloudflareError({
          operation,
          reason: "Unreachable",
          status: null,
        });
        const response = yield* http
          .execute(
            request(`${CLOUDFLARE_API_ORIGIN}/accounts/${accountId}`).pipe(
              HttpClientRequest.bearerToken(token),
            ),
          )
          .pipe(
            Effect.timeoutFail({ duration: timeout, onTimeout: () => unreachable }),
            Effect.catchTags({
              RequestError: () => Effect.fail(unreachable),
              ResponseError: () => Effect.fail(unreachable),
            }),
          );

        yield* Effect.annotateCurrentSpan({ "http.response.status_code": response.status });

        if (response.status < 200 || response.status >= 300) {
          return yield* new AppRuntimeCloudflareError({
            operation,
            reason: statusFailure(response.status),
            status: response.status,
          });
        }

        return response;
      });

      const confirmed = (operation: AppRuntimeCloudflareOperation) =>
        Effect.flatMap((response: HttpClientResponse.HttpClientResponse) =>
          HttpClientResponse.schemaBodyJson(CloudflareEnvelopeSchema)(response).pipe(
            Effect.filterOrFail(
              ({ success }) => success,
              () => new AppRuntimeCloudflareError({ operation, reason: "Rejected", status: null }),
            ),
            Effect.catchTags({
              ParseError: () =>
                Effect.fail(
                  new AppRuntimeCloudflareError({ operation, reason: "Rejected", status: null }),
                ),
              ResponseError: () =>
                Effect.fail(
                  new AppRuntimeCloudflareError({
                    operation,
                    reason: "Unreachable",
                    status: null,
                  }),
                ),
            }),
            Effect.asVoid,
          ),
        );

      return {
        putBundle: Effect.fn("cloudflareApps.putBundle")(function* ({
          bucket,
          sha,
          bytes,
        }: PutAppBundleOptions) {
          yield* call({
            operation: "putBundle",
            timeout: CLOUDFLARE_UPLOAD_TIMEOUT,
            request: (accountUrl) =>
              HttpClientRequest.put(
                `${accountUrl}/r2/buckets/${bucket}/objects/${appBundleKey(sha)}`,
              ).pipe(HttpClientRequest.bodyUint8Array(bytes, BUNDLE_CONTENT_TYPE)),
          });
        }),
        getBundle: Effect.fn("cloudflareApps.getBundle")(function* ({
          bucket,
          sha,
        }: GetAppBundleOptions) {
          const unreachable = new AppRuntimeCloudflareError({
            operation: "getBundle",
            reason: "Unreachable",
            status: null,
          });

          return yield* call({
            operation: "getBundle",
            timeout: CLOUDFLARE_READ_TIMEOUT,
            request: (accountUrl) =>
              HttpClientRequest.get(
                `${accountUrl}/r2/buckets/${bucket}/objects/${appBundleKey(sha)}`,
              ),
          }).pipe(
            Effect.flatMap((response) =>
              response.arrayBuffer.pipe(
                Effect.catchTag("ResponseError", () => Effect.fail(unreachable)),
              ),
            ),
            Effect.map((buffer) => new Uint8Array(buffer)),
            Effect.retry({ schedule: CLOUDFLARE_READ_RETRY, while: isTransient }),
            Effect.catchTag("AppRuntimeCloudflareError", (error) =>
              Effect.fail(
                error.reason === "NotFound"
                  ? new AppBundleNotFoundError({ bundleSha: sha })
                  : error,
              ),
            ),
          );
        }),
        putScript: Effect.fn("cloudflareApps.putScript")(function* (options: PutAppScriptOptions) {
          yield* Effect.annotateCurrentSpan({
            "app.runtime.namespace": options.namespace,
            "app.runtime.script": options.script,
          });

          yield* call({
            operation: "putScript",
            timeout: CLOUDFLARE_UPLOAD_TIMEOUT,
            request: (accountUrl) =>
              HttpClientRequest.put(
                `${accountUrl}/workers/dispatch/namespaces/${options.namespace}/scripts/${options.script}`,
              ).pipe(HttpClientRequest.bodyFormData(scriptForm(options))),
          }).pipe(confirmed("putScript"));
        }),
        deleteScripts: Effect.fn("cloudflareApps.deleteScripts")(function* ({
          namespace,
          tag,
        }: DeleteAppScriptsOptions) {
          yield* Effect.annotateCurrentSpan({ "app.runtime.namespace": namespace });

          yield* call({
            operation: "deleteScripts",
            timeout: CLOUDFLARE_READ_TIMEOUT,
            request: (accountUrl) =>
              HttpClientRequest.del(
                `${accountUrl}/workers/dispatch/namespaces/${namespace}/scripts`,
              ).pipe(HttpClientRequest.setUrlParam("tags", `${tag}:yes`)),
          }).pipe(confirmed("deleteScripts"));
        }),
      };
    }),
  },
) {}
