import type { SegmentFrame } from "./segmentStream.ts";
import { Array, Clock, Duration, Effect, Option, Ref, Stream, SubscriptionRef } from "effect";

export const STORY_AGENT_TYPING_CHARS_PER_SECOND = 50;

export const STORY_AGENT_TYPING_MAX_LAG = Duration.seconds(2);

export const STORY_SEGMENT_FRAME_SPACING = Duration.millis(100);

const FRAME_MILLIS = Duration.toMillis(STORY_SEGMENT_FRAME_SPACING);

const LAG_MILLIS = Duration.toMillis(STORY_AGENT_TYPING_MAX_LAG);

const FRAME_CHARS = Math.round((STORY_AGENT_TYPING_CHARS_PER_SECOND * FRAME_MILLIS) / 1000);

interface Arrival {
  readonly end: number;
  readonly at: number;
}

interface PaceGoal {
  readonly text: string;
  readonly arrivals: ReadonlyArray<Arrival>;
  readonly finished: boolean;
}

const NO_GOAL: PaceGoal = { text: "", arrivals: [], finished: false };

interface PaceState {
  readonly shown: string;
  readonly seq: number;
  readonly lastFrameAt: Option.Option<number>;
  readonly firstFrameAt: Option.Option<number>;
  readonly caughtUp: boolean;
}

const NOTHING_SHOWN: PaceState = {
  shown: "",
  seq: 0,
  lastFrameAt: Option.none(),
  firstFrameAt: Option.none(),
  caughtUp: false,
};

const sharedLength = (left: string, right: string) =>
  Option.getOrElse(
    Array.findFirstIndex(left.split(""), (char, index) => right[index] !== char),
    () => left.length,
  );

const isHighSurrogate = (code: number) => code >= 0xd8_00 && code <= 0xdb_ff;

interface RetargetOptions {
  readonly goal: PaceGoal;
  readonly text: string;
  readonly now: number;
}

const retarget = ({ goal, text, now }: RetargetOptions) => {
  if (text === goal.text) return goal;

  const kept = sharedLength(goal.text, text);

  return {
    ...goal,
    text,
    arrivals: [
      ...Array.map(goal.arrivals, ({ end, at }) => ({ end: Math.min(end, kept), at })),
      ...Option.toArray(
        Option.liftPredicate({ end: text.length, at: now }, () => text.length > kept),
      ),
    ],
  };
};

interface FrameEndOptions {
  readonly from: number;
  readonly goal: PaceGoal;
  readonly now: number;
}

const frameEnd = ({ from, goal, now }: FrameEndOptions) => {
  const owed = Array.reduce(goal.arrivals, 0, (chars, { end, at }) =>
    Math.max(
      chars,
      Math.ceil(((end - from) * FRAME_MILLIS) / Math.max(FRAME_MILLIS, at + LAG_MILLIS - now)),
    ),
  );
  const cut = Math.min(goal.text.length, from + Math.max(FRAME_CHARS, owed));

  return cut < goal.text.length && isHighSurrogate(goal.text.charCodeAt(cut - 1)) ? cut + 1 : cut;
};

const waitForSpacing = (lastFrameAt: Option.Option<number>) =>
  Option.match(lastFrameAt, {
    onNone: () => Effect.void,
    onSome: (at) =>
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Effect.sleep(Duration.millis(Math.max(0, at + FRAME_MILLIS - now))),
      ),
  });

const goalChange = (goals: SubscriptionRef.SubscriptionRef<PaceGoal>, seen: PaceGoal) =>
  goals.changes.pipe(
    Stream.filter((goal: PaceGoal) => goal !== seen),
    Stream.runHead,
  );

type FrameWrite<E, R> = (frame: SegmentFrame) => Effect.Effect<void, E, R>;

interface PaceStepOptions<E, R> {
  readonly goals: SubscriptionRef.SubscriptionRef<PaceGoal>;
  readonly frame: FrameWrite<E, R>;
  readonly framed: Ref.Ref<boolean>;
  readonly state: PaceState;
}

const paceStep = <E, R>({ goals, frame, framed, state }: PaceStepOptions<E, R>) =>
  Effect.gen(function* () {
    const goal = yield* SubscriptionRef.get(goals);

    if (goal.text === state.shown && goal.finished) return { ...state, caughtUp: true };
    if (goal.text === state.shown) return yield* Effect.as(goalChange(goals, goal), state);

    yield* waitForSpacing(state.lastFrameAt);

    const now = yield* Clock.currentTimeMillis;
    const latest = yield* SubscriptionRef.get(goals);

    const from = sharedLength(state.shown, latest.text);
    const text = latest.text.slice(0, frameEnd({ from, goal: latest, now }));
    const seq = state.seq + 1;

    if (text === state.shown) return state;

    yield* Effect.uninterruptible(Effect.zipRight(frame({ seq, text }), Ref.set(framed, true)));

    return {
      ...state,
      shown: text,
      seq,
      lastFrameAt: Option.some(now),
      firstFrameAt: Option.orElse(state.firstFrameAt, () => Option.some(now)),
    };
  });

export interface PaceSegmentOptions<A, E, R, FE, FR> {
  readonly frame: FrameWrite<FE, FR>;
  readonly framed: Ref.Ref<boolean>;
  readonly draft: (show: (text: string) => Effect.Effect<void>) => Effect.Effect<A, E, R>;
}

export const paceSegment = Effect.fn("stories.interactive.paceSegment")(function* <
  A,
  E,
  R,
  FE,
  FR,
>({ frame, framed, draft }: PaceSegmentOptions<A, E, R, FE, FR>) {
  const goals = yield* SubscriptionRef.make(NO_GOAL);

  const show = (text: string) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      SubscriptionRef.update(goals, (goal) => retarget({ goal, text, now })),
    );
  const finish = SubscriptionRef.update(goals, (goal) => ({ ...goal, finished: true }));
  const [drafted, paced] = yield* Effect.all(
    [
      Effect.tap(draft(show), () => finish),
      Effect.iterate(NOTHING_SHOWN, {
        while: ({ caughtUp }) => !caughtUp,
        body: (state) => paceStep({ goals, frame, framed, state }),
      }),
    ],
    { concurrency: 2 },
  );

  return { drafted, shown: paced.shown, seq: paced.seq, firstFrameAt: paced.firstFrameAt };
});
