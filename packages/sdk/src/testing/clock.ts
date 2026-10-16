import {
  Array,
  Chunk,
  Clock,
  Duration,
  Effect,
  Equal,
  Option,
  Order,
  Predicate,
  Ref,
  type TestClock,
  TestServices,
} from "effect";
import { STREAM_ANSWER_BUDGET } from "#app/progress";

const IDLE_TICK = Duration.millis(1);

type Step = (clock: TestClock.TestClock, pending: ReadonlyArray<number>) => Effect.Effect<void>;

const isTestClock = (clock: Clock.Clock): clock is TestClock.TestClock =>
  Predicate.hasProperty(clock, "sleeps") && Predicate.hasProperty(clock, "setTime");

const tick = TestServices.provideLive(Effect.sleep(IDLE_TICK));

const liveNow = TestServices.provideLive(Clock.currentTimeMillis);

const idleSleeps = (clock: TestClock.TestClock) =>
  Effect.gen(function* () {
    yield* tick;
    const before = yield* clock.sleeps;
    yield* tick;
    const after = yield* clock.sleeps;

    return Equal.equals(before, after) ? Chunk.toReadonlyArray(after) : [];
  });

const jumpToEarliest = (clock: TestClock.TestClock, instants: ReadonlyArray<number>) =>
  Array.match(instants, {
    onEmpty: () => Effect.void,
    onNonEmpty: (sleeps) => clock.setTime(Array.min(sleeps, Order.number)),
  });

const runAlongside = <A, E, R>(effect: Effect.Effect<A, E, R>, step: Step) =>
  Clock.clockWith((clock) =>
    Option.match(Option.liftPredicate(clock, isTestClock), {
      onNone: () => effect,
      onSome: (testClock) =>
        Effect.raceFirst(
          effect,
          Effect.forever(
            Effect.flatMap(idleSleeps(testClock), (pending) => step(testClock, pending)),
          ),
        ),
    }),
  );

export const whileClockRuns = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  runAlongside(effect, jumpToEarliest);

export const whileAnswerPending = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const budgetEnd = (yield* Clock.currentTimeMillis) + Duration.toMillis(STREAM_ANSWER_BUDGET);
    const pacedAt = yield* Ref.make(yield* liveNow);

    const step: Step = (clock, pending) =>
      Effect.gen(function* () {
        const now = yield* liveNow;
        const last = yield* Ref.getAndSet(pacedAt, now);

        yield* Array.match(pending, {
          onEmpty: () => Effect.void,
          onNonEmpty: (sleeps) =>
            Array.every(sleeps, (at) => at === budgetEnd)
              ? clock.adjust(Duration.millis(now - last))
              : jumpToEarliest(clock, sleeps),
        });
      });

    return yield* runAlongside(effect, step);
  });
