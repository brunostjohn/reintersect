import type { MuxWebhookEvent } from "@reintersect/effect/services";
import { HttpApiError } from "@effect/platform";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Exit } from "effect";
import { dispatchMuxEvent } from "./webhookDispatch";

const WEBHOOK_DEDUPE_TTL = Duration.days(1);

const accepted = { status: "ok" } as const;

export const deliverMuxEvent = Effect.fn("videos.webhook.deliver")(function* (
  event: MuxWebhookEvent,
) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({ "mux.webhook.id": event.id, "mux.webhook.type": event.type });

  const dedupeKey = `mux:webhook:${event.id}`;
  const fresh = yield* redis
    .setIfAbsent(dedupeKey, "1", WEBHOOK_DEDUPE_TTL)
    .pipe(
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Deduplicating a Mux webhook failed", { eventId: event.id }).pipe(
          Effect.as(true),
        ),
      ),
    );

  if (!fresh) {
    yield* Effect.annotateCurrentSpan("mux.webhook.duplicate", true);

    return accepted;
  }

  const releaseForRedelivery = redis
    .delete(dedupeKey)
    .pipe(
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Releasing a Mux webhook for redelivery failed", { eventId: event.id }),
      ),
    );

  yield* dispatchMuxEvent(event).pipe(
    Effect.onExit(
      Exit.match({ onSuccess: () => Effect.void, onFailure: () => releaseForRedelivery }),
    ),
    Effect.catchAll((error) =>
      Effect.logWarning("Applying a Mux webhook failed; asking Mux to retry", {
        eventId: event.id,
        type: event.type,
        tag: error._tag,
      }).pipe(Effect.zipRight(Effect.fail(new HttpApiError.ServiceUnavailable()))),
    ),
  );

  return accepted;
});
