import type { MirrorCall, MirrorSegment } from "#memory/callSelect";
import type { CallCounterparts } from "./types";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { detectCounterpartKept, hasCounterpartKeptPhrase } from "#calls/live/kept";
import { segmentQuote } from "#memory/callMirrorProvenance";
import { timelineOrigin } from "#memory/callTurns";
import { keepCounterpartPromise } from "./keep";
import { guestEntityName, openCounterpartPromises } from "./promises";

export interface KeepPromisesHeardOnCallOptions {
  readonly call: MirrorCall;
  readonly counterparts: CallCounterparts;
  readonly segments: ReadonlyArray<MirrorSegment>;
  readonly transcriptVersion: number;
}

export const keepPromisesHeardOnCall = Effect.fn("calls.counterparts.keepHeard")(function* ({
  call,
  counterparts,
  segments,
  transcriptVersion,
}: KeepPromisesHeardOnCallOptions) {
  const theirSide = Array.filter(
    call.participants,
    ({ id, kind }) =>
      (kind === "guest" || kind === "external") &&
      !HashSet.has(counterparts.internalParticipantIds, id),
  );
  const theirSideIds = HashSet.fromIterable(Array.map(theirSide, ({ id }) => id));
  const spoken = Array.filter(
    segments,
    ({ participantId, text }) =>
      HashSet.has(theirSideIds, participantId) && hasCounterpartKeptPhrase(text),
  );

  if (spoken.length === 0) return 0;

  const promises = yield* openCounterpartPromises({
    excludeCallId: call.id,
    names: Array.dedupe([
      ...Array.map(counterparts.all, ({ normalizedName }) => normalizedName),
      ...Array.filterMap(theirSide, ({ guestName }) => guestEntityName(guestName)),
    ]),
    organizationId: call.organizationId,
    teamId: call.teamId,
  });
  const heard = pipe(
    spoken,
    Array.filterMap((segment) =>
      Option.map(
        detectCounterpartKept({ commitments: promises, text: segment.text }),
        (promise) => ({
          promise,
          segment,
        }),
      ),
    ),
    Array.dedupeWith((left, right) => left.promise.id === right.promise.id),
  );
  const originMs = timelineOrigin(call);
  const kept = yield* Effect.forEach(
    heard,
    ({ promise, segment }) => {
      const observedAt = new Date(originMs + segment.startMs);

      return keepCounterpartPromise({
        callId: call.id,
        keptAt: observedAt,
        memoryId: promise.id,
        organizationId: call.organizationId,
        provenance: {
          source: {
            sourceKind: "call",
            callId: call.id,
            postId: call.postId,
            transcriptVersion,
            segment: { id: segment.id, seq: segment.seq, startMs: segment.startMs },
          },
          authorMemberId: null,
          observedAt,
          quote: segmentQuote(segment.text),
        },
        subject: {
          memberId: call.createdBy.id,
          orgId: call.organizationId,
          userId: call.createdBy.userId,
          circleId: call.teamId,
        },
        via: "call",
      }).pipe(
        Effect.as(true),
        Effect.catchTag("MemoryNotFoundError", () => Effect.succeed(false)),
      );
    },
    { concurrency: 1 },
  );

  return Array.filter(kept, Boolean).length;
});
