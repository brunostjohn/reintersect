import type { RedisSynchronizationAdapter } from "#services/redis/synchronization/types";
import { createId } from "@paralleldrive/cuid2";
import { Chunk, Duration, Effect, Fiber, Option, Schema } from "effect";
import { type SignalEvent, SignalEventSchema, SignalTransitionResultSchema } from "./protocol";
import { SIGNAL_TRANSITION_SCRIPT } from "./script";

export const SIGNAL_ACK_DURATION = Duration.seconds(5);
export const SIGNAL_INITIAL_TTL = Duration.seconds(10);
export const SIGNAL_RETENTION_DURATION = Duration.seconds(5);

/**
 * A reader only ends when the signal's key expired and a later generation replaced it. Re-attaching
 * is correct, but immediate re-attachment would hammer Redis, so waiters back off between attempts.
 */
const SIGNAL_REATTACH_DELAY = Duration.millis(100);

type SignalAction = "signal" | "ack" | "complete";

type PendingSignalEvent = Extract<SignalEvent, { type: "signal" }>;

const pendingSignalIn = (
  events: Chunk.Chunk<SignalEvent>,
  pending: Option.Option<PendingSignalEvent>,
) =>
  Chunk.reduce(events, pending, (current, event) =>
    event.type === "signal"
      ? Option.some(event)
      : Option.filter(
          current,
          (signal) =>
            signal.operationId !== event.operationId || signal.generation !== event.generation,
        ),
  );

interface SignalIdentity {
  readonly generation: string;
  readonly operationId: string;
}

interface SignalTransitionOptions extends SignalIdentity {
  readonly action: SignalAction;
  readonly receiverId?: string;
}

const mailboxIdForSignal = (kind: string, id: string) => `redis-sync:${kind}:${id}`;

interface MakeRedisSignalOptions {
  readonly adapter: RedisSynchronizationAdapter;
  readonly id: string;
  readonly kind: "fiber-interrupt" | "one-shot";
}

export const makeRedisSignal = ({ adapter, id, kind }: MakeRedisSignalOptions) => {
  const mailboxId = mailboxIdForSignal(kind, id);
  const mailbox = adapter.mailbox({ id: mailboxId, message: SignalEventSchema });

  const transition = Effect.fn("RedisSignal.transition")(function* ({
    action,
    operationId,
    generation,
    receiverId = "",
  }: SignalTransitionOptions) {
    const result = yield* adapter.atomicTransition({
      arguments: [
        action,
        operationId,
        generation,
        receiverId,
        String(Duration.toMillis(SIGNAL_ACK_DURATION)),
        String(Duration.toMillis(SIGNAL_INITIAL_TTL)),
        String(Duration.toMillis(SIGNAL_RETENTION_DURATION)),
      ],
      mailboxId,
      script: SIGNAL_TRANSITION_SCRIPT,
    });

    return yield* Schema.decodeUnknown(Schema.parseJson(SignalTransitionResultSchema))(result);
  });

  const complete = Effect.fn("RedisSignal.complete")((identity: SignalIdentity) =>
    transition({ action: "complete", ...identity }),
  );

  const waitForTerminalEvent = Effect.fn("RedisSignal.waitForTerminalEvent")(function* (
    identity: SignalIdentity,
  ) {
    const reader = yield* mailbox.attach;

    yield* reader.take.pipe(
      Effect.repeat({
        until: (event) =>
          event.operationId === identity.operationId &&
          event.generation === identity.generation &&
          (event.type === "ack" || event.type === "complete"),
      }),
      Effect.asVoid,
      Effect.catchTag("NoSuchElementException", () => Effect.void),
    );
  });

  const send = Effect.uninterruptibleMask((restore) =>
    Effect.scoped(
      Effect.gen(function* () {
        const requested = {
          operationId: createId(),
          generation: createId(),
        };
        const initial = yield* transition({ action: "signal", ...requested });
        const identity = {
          operationId: initial.operationId,
          generation: initial.generation,
        };

        if (initial.completed) {
          return;
        }

        yield* Effect.addFinalizer(() =>
          complete(identity).pipe(
            Effect.catchAll(() =>
              Effect.logWarning("Redis signal cleanup failed; its TTL will expire it.").pipe(
                Effect.annotateLogs({ signalId: id, signalKind: kind }),
              ),
            ),
            Effect.asVoid,
          ),
        );

        const remaining = Math.max(0, initial.deadline - initial.now);

        if (remaining > 0) {
          yield* Effect.raceFirst(
            waitForTerminalEvent(identity),
            Effect.sleep(Duration.millis(remaining)),
          ).pipe(restore);
        }

        yield* complete(identity);
      }),
    ),
  );

  const readSignalAttempt = Effect.scoped(
    Effect.gen(function* () {
      const reader = yield* mailbox.attach;

      return yield* reader.take.pipe(
        Effect.repeat({ until: (event) => event.type === "signal" }),
        Effect.asSome,
        Effect.catchTag("NoSuchElementException", () =>
          Effect.sleep(SIGNAL_REATTACH_DELAY).pipe(Effect.as(Option.none())),
        ),
      );
    }),
  );
  const waitForSignal = readSignalAttempt.pipe(
    Effect.repeat({ until: Option.isSome }),
    Effect.map(Option.getOrThrow),
  );

  const acknowledge = Effect.fn("RedisSignal.acknowledge")(function* (identity: SignalIdentity) {
    yield* transition({
      action: "ack",
      ...identity,
      receiverId: createId(),
    });
  });

  const awaitSignal = Effect.gen(function* () {
    const signal = yield* waitForSignal;

    yield* acknowledge(signal);
  });

  const readLiveSignalAttempt = Effect.scoped(
    Effect.gen(function* () {
      const reader = yield* mailbox.attach;

      const scanned = yield* Effect.iterate(
        { live: Option.none<PendingSignalEvent>(), ended: false },
        {
          while: ({ live, ended }) => Option.isNone(live) && !ended,
          body: ({ live }) =>
            reader.takeAll.pipe(
              Effect.map(([events, done]) => ({
                live: pendingSignalIn(events, live),
                ended: done,
              })),
            ),
        },
      );

      return yield* Option.match(scanned.live, {
        onNone: () =>
          Effect.sleep(SIGNAL_REATTACH_DELAY).pipe(Effect.as(Option.none<PendingSignalEvent>())),
        onSome: (event) => Effect.succeed(Option.some(event)),
      });
    }),
  );
  const waitForLiveSignal = readLiveSignalAttempt.pipe(
    Effect.repeat({ until: Option.isSome }),
    Effect.map(Option.getOrThrow),
  );

  const attachFiber = <A, E>(fiber: Fiber.RuntimeFiber<A, E>) =>
    Effect.gen(function* () {
      const alreadyCompleted = yield* Fiber.poll(fiber);

      if (Option.isSome(alreadyCompleted)) {
        return;
      }

      const signal = waitForLiveSignal.pipe(
        Effect.map((event) => ({ _tag: "Signal" as const, event })),
      );
      const completed = Fiber.await(fiber).pipe(Effect.map(() => ({ _tag: "Completed" as const })));

      yield* Effect.raceFirst(signal, completed).pipe(
        Effect.flatMap((result) => {
          if (result._tag === "Completed") {
            return Effect.void;
          }

          return Fiber.poll(fiber).pipe(
            Effect.flatMap(
              Option.match({
                onNone: () =>
                  Fiber.interrupt(fiber).pipe(Effect.andThen(acknowledge(result.event))),
                onSome: () => Effect.void,
              }),
            ),
          );
        }),
        Effect.catchAll(() =>
          Effect.logWarning("Redis fiber interrupt watcher failed; detaching it.").pipe(
            Effect.annotateLogs({ interruptId: id }),
          ),
        ),
        Effect.forkScoped,
      );
    });

  return { send, awaitSignal, attachFiber };
};
