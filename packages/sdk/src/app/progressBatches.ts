import type { CheckedAnswer, PendingAnswer } from "./progressTypes";
import { Clock, Duration, Effect, type Exit, Fiber, Option, Queue, Stream } from "effect";

export const PROGRESS_UPDATE_INTERVAL = Duration.millis(500);

type Answers<E> = Queue.Dequeue<Exit.Exit<CheckedAnswer, Option.Option<E>>>;

type Arrival<E> = Fiber.RuntimeFiber<Option.Option<CheckedAnswer>, E>;

interface Gathering<E> {
  readonly pending: PendingAnswer;
  readonly next: Option.Option<Arrival<E>>;
}

interface GatherOptions<E> {
  readonly answers: Answers<E>;
  readonly gathering: Gathering<E>;
  readonly until: number;
}

export interface SendBatchesOptions<E, E2, R> {
  readonly answers: Stream.Stream<CheckedAnswer, E, R>;
  readonly send: (pending: PendingAnswer) => Effect.Effect<boolean, E2, R>;
}

const NOTHING_PENDING: PendingAnswer = { latest: Option.none(), final: false };

const arrival = <E>(answers: Answers<E>) =>
  Effect.fork(
    Effect.flatten(Queue.take(answers)).pipe(
      Effect.asSome,
      Effect.catchAll(Option.match({ onNone: () => Effect.succeedNone, onSome: Effect.fail })),
    ),
  );

interface ReceivedOptions<E> {
  readonly answers: Answers<E>;
  readonly pending: PendingAnswer;
  readonly item: Option.Option<CheckedAnswer>;
}

const received = <E>({ answers, pending, item }: ReceivedOptions<E>) =>
  Option.match(item, {
    onNone: () =>
      Effect.succeed<Gathering<E>>({ pending: { ...pending, final: true }, next: Option.none() }),
    onSome: (checked) =>
      Effect.map(
        arrival(answers),
        (next): Gathering<E> => ({
          pending: { latest: Option.some(checked), final: false },
          next: Option.some(next),
        }),
      ),
  });

const gather = <E>({
  answers,
  gathering,
  until,
}: GatherOptions<E>): Effect.Effect<Gathering<E>, E> =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;

    if (gathering.pending.final || Option.isNone(gathering.next) || now >= until) return gathering;

    const item = yield* Effect.timeoutOption(
      Fiber.join(gathering.next.value),
      Duration.millis(until - now),
    );

    return yield* Option.match(item, {
      onNone: () => Effect.succeed(gathering),
      onSome: (arrived) =>
        Effect.flatMap(received({ answers, pending: gathering.pending, item: arrived }), (next) =>
          gather({ answers, gathering: next, until }),
        ),
    });
  });

export const sendBatches = <E, E2, R>({ answers, send }: SendBatchesOptions<E, E2, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const queue = yield* Stream.toQueueOfElements(answers);

      const batches = (next: Arrival<E>): Effect.Effect<void, E | E2, R> =>
        Effect.gen(function* () {
          const first = yield* Fiber.join(next);
          const opened = yield* received({ answers: queue, pending: NOTHING_PENDING, item: first });
          const now = yield* Clock.currentTimeMillis;
          const { pending, next: upcoming } = yield* gather({
            answers: queue,
            gathering: opened,
            until: now + Duration.toMillis(PROGRESS_UPDATE_INTERVAL),
          });
          const more = yield* send(pending);

          return yield* Option.match(
            Option.filter(upcoming, () => more),
            { onNone: () => Effect.void, onSome: batches },
          );
        });

      yield* batches(yield* arrival(queue));
    }),
  );
