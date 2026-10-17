import type { ReintersectStreamErrorResponse } from "@reintersect/api";
import type { AppStreamFailureReason } from "@reintersect/database/generatedClient";
import type { AppStreamActivityRow } from "@reintersect/database/turnState";
import type { AppStreamHookStream } from "./afterIngest";
import type { AppStreamHookRejection } from "./rejection";
import { HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { appStreamActivity } from "@reintersect/database/turnState";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { streamCreatorSubject } from "./afterIngest";
import { appStreamErrorStatus } from "./errors";
import { rejectionDetails } from "./rejection";

type HookRejectionStream = AppStreamHookStream & AppStreamActivityRow;

interface RecordHookFailureOptions {
  readonly verified: Option.Option<HookRejectionStream>;
  readonly failureReason: Option.Option<AppStreamFailureReason>;
}

const recordHookFailure = ({ verified, failureReason }: RecordHookFailureOptions) =>
  Effect.transposeMapOption(
    Option.all({ stream: verified, reason: failureReason }),
    ({ stream, reason }) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const now = yield* Clock.currentTimeMillis;
        const { lastEventAt } = appStreamActivity(stream);
        const lastFailureAt = Math.max(now, (lastEventAt?.getTime() ?? 0) + 1);

        yield* db.appStream.updateMany({
          where: { id: stream.id },
          data: { lastFailureAt: new Date(lastFailureAt), lastFailureReason: reason },
        });
      }).pipe(
        Effect.catchAll((cause) =>
          Effect.logWarning("Failed to record the app stream delivery failure", {
            cause,
            streamId: stream.id,
          }),
        ),
      ),
  );

interface RejectHookEventOptions {
  readonly streamId: string;
  readonly found: Option.Option<HookRejectionStream>;
  readonly verified: Option.Option<HookRejectionStream>;
  readonly error: AppStreamHookRejection;
}

export const rejectHookEvent = Effect.fn("appStreams.rejectHookEvent")(function* ({
  streamId,
  found,
  verified,
  error,
}: RejectHookEventOptions) {
  const analytics = yield* AnalyticsService;

  const details = rejectionDetails(error);

  yield* recordHookFailure({ verified, failureReason: details.failureReason });
  yield* Effect.transposeMapOption(
    Option.all({ subject: Option.flatMap(found, streamCreatorSubject), reason: details.reason }),
    ({ subject, reason }) =>
      analytics
        .forSubject(subject)
        .capture("app_stream_event_rejected", { stream_id: streamId, reason }),
  );

  return HttpServerResponse.unsafeJson(
    {
      ok: false,
      error: details.code,
      message: details.message,
      retry_after_seconds: Option.getOrUndefined(details.retryAfterSeconds),
    } satisfies ReintersectStreamErrorResponse,
    {
      status: appStreamErrorStatus(error),
      headers: Option.match(details.retryAfterSeconds, {
        onNone: () => ({}),
        onSome: (seconds) => ({ "Retry-After": String(seconds) }),
      }),
    },
  );
});
