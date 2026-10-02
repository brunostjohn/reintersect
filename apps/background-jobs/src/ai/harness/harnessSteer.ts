import type { SegmentBoundaryRefs } from "#ai/splitSteerSegments";
import type { ClaimedSteerRow } from "#exports/services/messageQueue";
import type { HarnessTurn } from "./types";
import { AiObservability } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Deferred, Duration, Effect, HashSet, Option, Ref, Schedule } from "effect";
import { userMessageToMarkdown } from "#ai/eventsToUiMessages";
import { armSegmentBoundary } from "#ai/splitSteerSegments";
import {
  claimPendingSteers,
  consumeQueuedMessage,
  releaseQueuedMessage,
  releaseSteerInjectClaims,
  steerInjectClaimId,
} from "#exports/services/messageQueue";

const STEER_POLL_INTERVAL = Duration.seconds(1);

const STEER_DELIVERY_TIMEOUT = Duration.seconds(30);

export interface HarnessSteerState {
  readonly open: Ref.Ref<boolean>;
  readonly delivered: Ref.Ref<HashSet.HashSet<string>>;
}

export const makeHarnessSteerState = Effect.all({
  open: Ref.make(true),
  delivered: Ref.make(HashSet.empty<string>()),
});

export interface SteerHarnessTurnOptions {
  readonly conversationId: string;
  readonly streamId: string;
  readonly attributeSenders: boolean;
  readonly turn: Pick<HarnessTurn, "agent" | "session">;
  readonly boundary: SegmentBoundaryRefs;
  readonly commitInitiator: Ref.Ref<string | undefined>;
  readonly state: HarnessSteerState;
  readonly stepStarted: Deferred.Deferred<void>;
}

interface DeliverSteerOptions extends SteerHarnessTurnOptions {
  readonly row: ClaimedSteerRow;
}

const steerText = ({ row, attributeSenders }: DeliverSteerOptions) =>
  userMessageToMarkdown({
    row: { ...row, attachments: row.event?.userMessage?.attachments ?? [] },
    attributeSenders,
    codingEnabled: true,
  });

const markDelivered = Effect.fn("ai.harness.steer.markDelivered")(function* (
  options: DeliverSteerOptions,
) {
  const { row, state } = options;

  yield* consumeQueuedMessage(row.id, steerInjectClaimId(options.streamId));
  yield* Ref.update(state.delivered, (delivered) =>
    Option.match(Option.fromNullable(row.eventId), {
      onNone: () => delivered,
      onSome: (eventId) => HashSet.add(delivered, eventId),
    }),
  );
});

const markSteered = Effect.fn("ai.harness.steer.markSteered")(function* (
  options: DeliverSteerOptions,
) {
  const { row } = options;

  yield* markDelivered(options);
  yield* Ref.set(options.commitInitiator, row.authorId);
  yield* armSegmentBoundary({ ...options.boundary, reason: "steer", triggeredById: row.authorId });
});

const releaseRejected = Effect.fn("ai.harness.steer.releaseRejected")(function* (
  options: DeliverSteerOptions,
) {
  yield* Ref.set(options.state.open, false);
  yield* releaseQueuedMessage(options.row.id, steerInjectClaimId(options.streamId));
});

const deliverSteer = (options: DeliverSteerOptions) => {
  const text = steerText(options);

  return Effect.if(text.length === 0, {
    onTrue: () => markDelivered(options).pipe(Effect.uninterruptible),
    onFalse: () =>
      options.turn.agent.steer({ session: options.turn.session, text }).pipe(
        Effect.timeout(STEER_DELIVERY_TIMEOUT),
        Effect.matchCauseEffect({
          onSuccess: () => markSteered(options).pipe(Effect.uninterruptible),
          onFailure: (cause) =>
            Effect.logWarning(
              "The agent turn did not take a steer, so it waits for the next turn",
              {
                cause,
                conversationId: options.conversationId,
                steerId: options.row.id,
              },
            ).pipe(Effect.zipRight(releaseRejected(options))),
        }),
      ),
  });
};

const deliverOrRelease = (options: DeliverSteerOptions) =>
  Effect.if(Ref.get(options.state.open), {
    onTrue: () => deliverSteer(options),
    onFalse: () => releaseQueuedMessage(options.row.id, steerInjectClaimId(options.streamId)),
  });

const claimAndDeliver = Effect.fn("ai.harness.steer.claim")(function* (
  options: SteerHarnessTurnOptions,
) {
  const observability = yield* AiObservability;

  const { conversationId, streamId } = options;
  const startedAt = yield* Clock.currentTimeMillis;
  const rows = yield* claimPendingSteers(conversationId, streamId);
  const deliveredBefore = HashSet.size(yield* Ref.get(options.state.delivered));

  yield* Effect.forEach(rows, (row) => deliverOrRelease({ ...options, row }), { discard: true });

  const endedAt = yield* Clock.currentTimeMillis;
  const deliveredCount = HashSet.size(yield* Ref.get(options.state.delivered)) - deliveredBefore;

  yield* observability
    .captureSpan({
      name: "steer_injected",
      input: { conversation_id: conversationId, stream_id: streamId, steers: rows.length },
      output: {
        messages: deliveredCount,
        authors: Array.dedupe(Array.map(rows, ({ authorId }) => authorId)).length,
      },
      latencyMs: endedAt - startedAt,
      startedAt,
      properties: { feature: "agent", conversation_id: conversationId },
    })
    .pipe(Effect.when(() => rows.length > 0));

  return yield* Ref.get(options.state.open);
});

export const steerHarnessTurn = (options: SteerHarnessTurnOptions) =>
  Deferred.await(options.stepStarted).pipe(
    Effect.zipRight(
      claimAndDeliver(options).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Failed to claim steered messages", {
            cause,
            conversationId: options.conversationId,
          }).pipe(Effect.zipRight(Ref.get(options.state.open))),
        ),
        Effect.repeat({ schedule: Schedule.spaced(STEER_POLL_INTERVAL), while: (open) => open }),
      ),
    ),
    Effect.withSpan("ai.harness.steerTurn"),
    Effect.forkScoped,
  );

export const releaseHarnessSteers = (conversationId: string, streamId: string) =>
  releaseSteerInjectClaims(conversationId, streamId).pipe(
    logAndIgnoreFailure({
      label: "Failed to release steer inject claims",
      context: { conversationId },
    }),
  );
