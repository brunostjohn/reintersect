import type { ExternalReferenceError } from "@reintersect/effect/schema";
import type { BackendAnalyticsEventProperties } from "@reintersect/effect/services";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Clock, Effect, Exit, Match, Option } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";

type RequestProperties = BackendAnalyticsEventProperties["external_reference_request_completed"];

interface ObserveExternalReferenceRequestOptions<A> {
  provider: RequestProperties["provider"];
  operation: RequestProperties["operation"];
  searchFilter?: RequestProperties["search_filter"];
  resultCount: (result: A) => number;
}

const failureCategory = Match.type<typeof ExternalReferenceError.Type>().pipe(
  Match.tagsExhaustive({
    ExternalReferenceDisconnected: () => "disconnected" as const,
    ExternalReferenceNotFound: () => "not_found" as const,
    ExternalReferenceWorkspaceMismatch: () => "workspace_mismatch" as const,
    ExternalReferenceUnavailable: () => "unavailable" as const,
    ExternalReferenceInvalidTarget: () => "invalid_target" as const,
    LinearAccountRequired: () => "account_required" as const,
    LinearAccountWorkspaceMismatch: () => "account_workspace_mismatch" as const,
    ExternalReferenceRateLimited: () => "rate_limited" as const,
  }),
);

export const observeExternalReferenceRequest = Effect.fn("analytics.externalReferenceRequest")(
  function* <A, E extends typeof ExternalReferenceError.Type, R>(
    request: Effect.Effect<A, E, R>,
    options: ObserveExternalReferenceRequestOptions<A>,
  ) {
    const analytics = yield* AnalyticsService;
    const auth = yield* CurrentPaid;

    const startedAt = yield* Clock.currentTimeMillis;

    return yield* request.pipe(
      Effect.onExit((exit) =>
        Effect.gen(function* () {
          const finishedAt = yield* Clock.currentTimeMillis;
          const properties: RequestProperties = {
            provider: options.provider,
            operation: options.operation,
            ...(options.searchFilter && { search_filter: options.searchFilter }),
            duration_ms: Math.max(0, finishedAt - startedAt),
            ...Exit.match(exit, {
              onSuccess: (result) => ({
                outcome: "success" as const,
                failure_category: "none" as const,
                result_count: options.resultCount(result),
              }),
              onFailure: (cause) => ({
                outcome: "failure" as const,
                failure_category: Option.match(Cause.failureOption(cause), {
                  onSome: failureCategory,
                  onNone: () => (Cause.isInterruptedOnly(cause) ? "interrupted" : "unexpected"),
                }),
                result_count: 0,
              }),
            }),
          };

          yield* Effect.annotateCurrentSpan(properties);
          yield* analytics
            .sessionFromAuth(auth)
            .capture("external_reference_request_completed", properties)
            .pipe(Effect.catchAllCause(() => Effect.void));
        }),
      ),
    );
  },
);
