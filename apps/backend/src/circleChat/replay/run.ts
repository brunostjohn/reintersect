import type { ReplayStep, ReplayStepContext, ReplayWorld } from "#circleChat/replay/types";
import { CORPUS_IDS, corpusById, fakeStructure } from "@reintersect/chat-structuring";
import { Array, Cause, Clock, Console, Duration, Effect, Match, Option, Ref } from "effect";
import { replayCorrection } from "#circleChat/replay/corrections";
import { ChatScriptNotFoundError } from "#circleChat/replay/errors";
import { replayDelete, replayEdit, replayMessage, replayReaction } from "#circleChat/replay/events";
import { lastStepAtMs, parseReplayArgs, replayClockMs, replaySteps } from "#circleChat/replay/plan";
import {
  REAL_STRUCTURING_WARNING,
  replayStructuringLayer,
  runsRealStructuring,
} from "#circleChat/replay/scheduler";
import { formatReplaySummary, summarizeReplay } from "#circleChat/replay/score";
import { INITIAL_REPLAY_STATE, noteSkipped } from "#circleChat/replay/state";
import { replayStructuring } from "#circleChat/replay/structure";
import { buildReplayWorld } from "#circleChat/replay/world";

const NANOS_PER_MILLI = 1_000_000n;

const HELP = [
  "Replays a circle chat script into a new circle on this stack.",
  "",
  "pnpm --filter @reintersect/backend chat:replay <scriptId> [flags]",
  "",
  "  --speed=instant|1x|4x      instant writes everything now, ending at the current time",
  "  --structurer=scripted|none|real",
  "                             scripted files messages with the fake structurer's labels;",
  "                             real lets the worker's structuring jobs run (paid model calls)",
  "  --circle=<slug>            the circle slug (default replay-<scriptId>)",
  "  --fresh                    delete this replay's circle first",
  "  --as=<personId>            write that person's messages as the seeded admin",
  "  --seed=<n>                 the fake structurer's seed (default 1)",
  "  --deferred=run|skip        run or skip the post-commit jobs (default run)",
  "",
  `Scripts: ${CORPUS_IDS.join(", ")}`,
].join("\n");

const replayClock = (nowMs: number): Clock.Clock => {
  const live = Clock.make();

  return {
    [Clock.ClockTypeId]: Clock.ClockTypeId,
    unsafeCurrentTimeMillis: () => nowMs,
    unsafeCurrentTimeNanos: () => BigInt(nowMs) * NANOS_PER_MILLI,
    currentTimeMillis: Effect.succeed(nowMs),
    currentTimeNanos: Effect.succeed(BigInt(nowMs) * NANOS_PER_MILLI),
    sleep: (duration) => live.sleep(duration),
  };
};

const runStep = (context: ReplayStepContext, step: ReplayStep) =>
  Match.value(step).pipe(
    Match.discriminatorsExhaustive("kind")({
      structure: ({ events }) => replayStructuring(context, events),
      script: ({ event }) =>
        Match.value(event).pipe(
          Match.discriminatorsExhaustive("kind")({
            message: (message) => replayMessage(context, message),
            reaction: (reaction) => replayReaction(context, reaction),
            edit: (edit) => replayEdit(context, edit),
            delete: (deletion) => replayDelete(context, deletion),
            correction: (correction) => replayCorrection(context, correction),
            agentRun: ({ runId }) => noteSkipped(context, `agent run ${runId}`),
            call: ({ callId }) => noteSkipped(context, `call ${callId}`),
            resource: ({ reference }) => noteSkipped(context, `resource ${reference}`),
            decision: ({ decisionId }) => noteSkipped(context, `decision ${decisionId}`),
          }),
        ),
    }),
  );

const describeStep = (step: ReplayStep) =>
  Match.value(step).pipe(
    Match.discriminatorsExhaustive("kind")({
      structure: ({ atMs }) => `structuring at ${atMs}ms`,
      script: ({ event }) => `${event.kind} at ${event.atMs}ms`,
    }),
  );

const FAILURE_NOTE_LINES = 6;

const failureNote = (step: ReplayStep, cause: Cause.Cause<unknown>) =>
  [
    describeStep(step),
    ...Array.map(
      Array.take(
        Array.filter(Cause.pretty(cause).split("\n"), (line) => line.trim() !== ""),
        FAILURE_NOTE_LINES,
      ),
      (line) => `      ${line.trim()}`,
    ),
  ].join("\n");

interface ReplayStepOptions {
  readonly world: ReplayWorld;
  readonly state: ReplayStepContext["state"];
  readonly step: ReplayStep;
  readonly atMs: number;
}

const replayStep = Effect.fn("chatReplay.step")(function* ({
  world,
  state,
  step,
  atMs,
}: ReplayStepOptions) {
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.sleep(Duration.millis(Math.max(0, atMs - now))).pipe(
    Effect.when(() => world.options.speed !== "instant"),
  );
  yield* runStep({ world, state, atMs }, step).pipe(
    Effect.withClock(replayClock(atMs)),
    Effect.catchAllCause((cause) =>
      Cause.isInterruptedOnly(cause)
        ? Effect.failCause(cause)
        : Effect.logWarning(
            `A replay step failed: ${describeStep(step)}`,
            Cause.pretty(cause),
          ).pipe(
            Effect.andThen(
              Ref.update(state, (current) => ({
                ...current,
                failed: Array.append(current.failed, failureNote(step, cause)),
              })),
            ),
          ),
    ),
  );
});

export const runChatReplay = Effect.fn("chatReplay.run")(function* (argv: ReadonlyArray<string>) {
  const request = yield* parseReplayArgs(argv);

  if (request.kind === "help") return yield* Console.log(HELP);

  const { options } = request;
  const script = yield* Option.match(corpusById(options.scriptId), {
    onNone: () =>
      Effect.fail(
        new ChatScriptNotFoundError({ scriptId: options.scriptId, available: CORPUS_IDS }),
      ),
    onSome: Effect.succeed,
  });
  const world = yield* buildReplayWorld({ script, options });
  const steps = replaySteps({
    script,
    structure: options.structurer === "scripted" ? fakeStructure(script, options.seed) : [],
  });
  const startedAtMs = yield* Clock.currentTimeMillis;
  const clockMs = replayClockMs({
    speed: options.speed,
    startedAtMs,
    lastAtMs: lastStepAtMs(steps),
  });
  const state = yield* Ref.make(INITIAL_REPLAY_STATE);

  yield* Console.warn(REAL_STRUCTURING_WARNING).pipe(
    Effect.when(() => runsRealStructuring(options)),
  );
  yield* Console.log(`Replaying ${script.id} (${steps.length} steps) into /circles/${world.slug}`);
  yield* Effect.forEach(
    steps,
    (step) => replayStep({ world, state, step, atMs: clockMs(step.atMs) }),
    { discard: true },
  ).pipe(Effect.provide(replayStructuringLayer(options)));

  const summary = yield* summarizeReplay({ world, state: yield* Ref.get(state) });

  yield* Console.log(formatReplaySummary(summary));
});
