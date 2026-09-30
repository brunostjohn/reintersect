import type { PublicRecapProcessingStatus, PublicRecapStatusEvent } from "#types/publicRecap";
import { Array, Duration, Effect, Match, Option, Schedule, Stream } from "effect";
import { CallRecapUnavailableError } from "#errors/index";
import { isRecapTokenShape } from "#schema/externalReferences/reintersectCall";
import { RedisClientService } from "#services/redis";
import { PublicRecapStatusEventSchema } from "#types/publicRecap";
import { publicRecapEventsChannel } from "./publicRecapKeys";
import { PublicRecapQueries } from "./publicRecapQueries";
import { hashSecret } from "./secrets";

export const PUBLIC_RECAP_EVENTS_MAX_DURATION = Duration.minutes(10);

export const PUBLIC_RECAP_EVENTS_HEARTBEAT = Duration.seconds(20);

const HEARTBEAT_FRAME = ": heartbeat\n\n";

type CallProcessingStatus = PublicRecapProcessingStatus | "pending";

export const toPublicRecapStatus = (processingStatus: CallProcessingStatus) =>
  Match.value(processingStatus).pipe(
    Match.when("pending", (): PublicRecapProcessingStatus => "transcribing"),
    Match.orElse((status): PublicRecapProcessingStatus => status),
  );

const isTerminal = ({ processingStatus }: PublicRecapStatusEvent) =>
  processingStatus === "ready" || processingStatus === "failed" || processingStatus === "skipped";

const unknownRecap = () => new CallRecapUnavailableError({ reason: "unknown" });

export interface ResolvePublicRecapEventsOptions {
  readonly token: string;
  readonly nowMs: number;
}

export const resolvePublicRecapEventsCall = Effect.fn("calls.publicRecap.resolveEventsCall")(
  function* ({ token, nowMs }: ResolvePublicRecapEventsOptions) {
    const queries = yield* PublicRecapQueries;

    if (!isRecapTokenShape(token)) return yield* unknownRecap();

    const invite = Array.head(yield* queries.inviteByTokenHash(hashSecret(token)));

    if (Option.isSome(invite)) {
      const { callId, recapExpiresAt } = invite.value;

      if (recapExpiresAt === null || recapExpiresAt.getTime() <= nowMs) {
        return yield* new CallRecapUnavailableError({ reason: "expired" });
      }

      return callId;
    }

    const shared = yield* queries.callByShareToken(token);

    return yield* Option.match(Array.head(shared), {
      onNone: () => Effect.fail(unknownRecap()),
      onSome: ({ id }) => Effect.succeed(id),
    });
  },
);

export const publicRecapStatusEvents = (callId: string) =>
  Stream.unwrapScoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const queries = yield* PublicRecapQueries;

      const channel = yield* redis.subscribe(publicRecapEventsChannel(callId));
      const updates = yield* channel.forSchema(PublicRecapStatusEventSchema).subscribe;
      const current = yield* queries.callProcessingStatus(callId).pipe(
        Effect.flatMap((rows) =>
          Option.match(Array.head(rows), {
            onNone: () => Effect.fail(unknownRecap()),
            onSome: ({ processingStatus }) =>
              Effect.succeed({ processingStatus: toPublicRecapStatus(processingStatus) }),
          }),
        ),
      );

      return Stream.succeed<PublicRecapStatusEvent>(current).pipe(
        Stream.concat(updates),
        Stream.changesWith((a, b) => a.processingStatus === b.processingStatus),
        Stream.takeUntil(isTerminal),
        Stream.interruptAfter(PUBLIC_RECAP_EVENTS_MAX_DURATION),
      );
    }),
  );

export const publicRecapStatusFrames = <E, R>(
  events: Stream.Stream<PublicRecapStatusEvent, E, R>,
) =>
  events.pipe(
    Stream.map((event) => `event: status\ndata: ${JSON.stringify(event)}\n\n`),
    Stream.merge(
      Stream.fromSchedule(Schedule.spaced(PUBLIC_RECAP_EVENTS_HEARTBEAT)).pipe(
        Stream.as(HEARTBEAT_FRAME),
      ),
      { haltStrategy: "left" },
    ),
  );

export interface PublishPublicRecapStatusOptions {
  readonly callId: string;
  readonly processingStatus: PublicRecapProcessingStatus;
}

export const publishPublicRecapStatus = Effect.fn("calls.publicRecap.publishStatus")(function* ({
  callId,
  processingStatus,
}: PublishPublicRecapStatusOptions) {
  const redis = yield* RedisClientService;

  const channel = yield* redis.subscribe(publicRecapEventsChannel(callId));

  yield* channel
    .forSchema(PublicRecapStatusEventSchema)
    .publish({ processingStatus })
    .pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Publishing a public recap status failed", {
          callId,
          processingStatus,
          cause: error,
        }),
      ),
    );
});

export const publishCurrentPublicRecapStatus = Effect.fn("calls.publicRecap.publishCurrentStatus")(
  function* (callId: string) {
    const queries = yield* PublicRecapQueries;

    const current = yield* queries.callProcessingStatus(callId).pipe(
      Effect.map(Array.head),
      Effect.catchTag("PublicRecapQueryError", () => Effect.succeed(Option.none())),
    );

    yield* Option.match(current, {
      onNone: () => Effect.void,
      onSome: ({ processingStatus }) =>
        publishPublicRecapStatus({
          callId,
          processingStatus: toPublicRecapStatus(processingStatus),
        }),
    });
  },
);
