import type { StackLease, StackRuntime } from "#types";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { Console, Effect, Schedule, Schema } from "effect";
import { makePreviewAliasStore } from "#preview-alias-store";

const PreviewRegistry = Schema.Struct({ hostnames: Schema.Array(Schema.String) });

interface MonitorPreviewAliasesOptions {
  readonly runtime: StackRuntime;
  readonly lease: StackLease;
  readonly serviceSecret: string;
}

export const monitorPreviewAliases = Effect.fn("devStack.monitorPreviewAliases")(
  (options: MonitorPreviewAliasesOptions) =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;

      const aliases = makePreviewAliasStore(options.runtime, options.lease);
      const refresh = client
        .execute(
          HttpClientRequest.get(
            `http://127.0.0.1:${options.lease.ports.dev.backend}/internal/previews/registry`,
          ).pipe(HttpClientRequest.bearerToken(options.serviceSecret)),
        )
        .pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(PreviewRegistry)),
          Effect.flatMap(({ hostnames }) => aliases.reconcile(hostnames)),
          Effect.timeout("5 seconds"),
        );

      yield* Effect.addFinalizer(() =>
        aliases.cleanup.pipe(
          Effect.catchTag("StackConfigurationError", () =>
            Console.warn("Preview alias cleanup failed; stale process-owned routes will expire"),
          ),
        ),
      );
      yield* refresh.pipe(
        Effect.catchTag("StackConfigurationError", (error) => Console.warn(error.message)),
        Effect.ignore,
        Effect.repeat(Schedule.spaced("5 seconds")),
      );
    }).pipe(Effect.provide(FetchHttpClient.layer)),
);
