import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type {
  CircleScript,
  MessageTimeline,
  Retriever,
  SimulationResult,
} from "@reintersect/chat-structuring/simulate";
import type {
  BackfillPass,
  BackfillPlacer,
  CircleBackfill,
} from "#evals/structuring/backfill/types";
import { chatMessagesAt } from "@reintersect/chat-structuring/script";
import { circlesOf } from "@reintersect/chat-structuring/simulate";
import { Array, Effect, HashSet, Option, Record } from "effect";
import { applyAnswer, batchLog, markPass, NO_PASSES } from "#evals/structuring/backfill/apply";
import {
  backfillWeeks,
  createdAtMs,
  nextTargets,
  oldestFirst,
  recheckTargets,
  unsettledOf,
} from "#evals/structuring/backfill/batches";
import { backfillRequest } from "#evals/structuring/backfill/request";

const EMPTY: CircleBackfill = {
  labels: new Map(),
  titles: new Map(),
  attempted: HashSet.empty(),
  changes: [],
  passTimes: new Map(),
  batches: [],
  escalated: HashSet.empty(),
  violations: 0,
  step: 0,
};

interface CircleContext<E, R> {
  readonly circle: CircleScript;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly retrieve: Retriever;
  readonly batch: number;
  readonly streamWindow: number;
  readonly anchorAtMs: number;
  readonly place: BackfillPlacer<E, R>;
}

interface RunBatchOptions<E, R> {
  readonly context: CircleContext<E, R>;
  readonly state: CircleBackfill;
  readonly pass: BackfillPass;
  readonly batchId: string;
  readonly targets: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly atMs: number;
}

const runBatch = <E, R>({ context, state, pass, batchId, targets, atMs }: RunBatchOptions<E, R>) =>
  Effect.gen(function* () {
    const { circle } = context;
    const { request, dormant } = backfillRequest({
      circle,
      messages: context.messages,
      labels: state.labels,
      titles: state.titles,
      retrieve: context.retrieve,
      streamWindow: context.streamWindow,
      pass,
      batchId,
      targets,
    });

    const answer = yield* context.place({ request, pass });
    const applied = applyAnswer({ circle, state, request, answer, atMs });
    const ids = Array.map(targets, ({ id }) => id);
    const next: CircleBackfill = {
      ...applied,
      attempted:
        pass === "place"
          ? HashSet.union(state.attempted, HashSet.fromIterable(ids))
          : state.attempted,
      escalated: HashSet.union(state.escalated, HashSet.fromIterable(answer.result.escalated)),
      passTimes: markPass({ passTimes: state.passTimes, ids, pass, atMs }),
      batches: [
        ...state.batches,
        batchLog({
          circle,
          labels: state.labels,
          request,
          dormant,
          answer,
          ignored: applied.violations - state.violations,
          atMs,
        }),
      ],
    };

    return { answer, state: next };
  });

const runStep = <E, R>(
  context: CircleContext<E, R>,
  state: CircleBackfill,
  targets: Array.NonEmptyReadonlyArray<ChatMessage>,
) =>
  Effect.gen(function* () {
    const batchId = `${context.circle.circleId}:${state.step}`;
    const atMs = createdAtMs(Array.lastNonEmpty(targets)) - context.circle.startMs;

    const placed = yield* runBatch({ context, state, pass: "place", batchId, targets, atMs });
    const rechecks = recheckTargets({
      messages: context.messages,
      unsettled: unsettledOf(
        placed.answer,
        Array.map(targets, ({ id }) => id),
      ),
      labels: placed.state.labels,
      batch: context.batch,
    });
    const settled = yield* Array.match(rechecks, {
      onEmpty: () => Effect.succeed(placed.state),
      onNonEmpty: (rows) =>
        Effect.map(
          runBatch({
            context,
            state: placed.state,
            pass: "recheck",
            batchId: `${batchId}:recheck`,
            targets: rows,
            atMs: atMs + 1,
          }),
          ({ state: rechecked }) => rechecked,
        ),
    });

    return { ...settled, step: state.step + 1 };
  });

const replayCircle = <E, R>(context: CircleContext<E, R>, weeks: number) =>
  Effect.iterate(
    { week: 0, state: EMPTY },
    {
      while: ({ week }) => week < weeks,
      body: ({ week, state }) =>
        Array.match(
          nextTargets({
            messages: context.messages,
            attempted: state.attempted,
            anchorAtMs: context.anchorAtMs,
            week,
            batch: context.batch,
          }),
          {
            onEmpty: () => Effect.succeed({ week: week + 1, state }),
            onNonEmpty: (targets) =>
              Effect.map(runStep(context, state, targets), (next) => ({ week, state: next })),
          },
        ),
    },
  );

const timelinesOf = (circle: CircleScript, state: CircleBackfill) => {
  const changes = Array.groupBy(state.changes, ({ messageId }) => messageId);

  return Array.map(
    circle.messages,
    (message): MessageTimeline => ({
      messageId: message.id,
      circleId: circle.circleId,
      arrivedAtMs: message.atMs,
      gold: message.gold,
      passes: state.passTimes.get(message.id) ?? NO_PASSES,
      changes: Option.getOrElse(Record.get(changes, message.id), () => []),
    }),
  );
};

export interface ReplayScriptOptions<E, R> {
  readonly script: ChatScript;
  readonly retrieve: Retriever;
  readonly batch: number;
  readonly streamWindow: number;
  readonly place: BackfillPlacer<E, R>;
}

export const replayScript = <E, R>({
  script,
  retrieve,
  batch,
  streamWindow,
  place,
}: ReplayScriptOptions<E, R>) =>
  Effect.gen(function* () {
    const history = Array.sort(chatMessagesAt(script, Number.POSITIVE_INFINITY), oldestFirst);
    const times = Array.map(history, createdAtMs);
    const anchorAtMs = Array.reduce(times, Number.NEGATIVE_INFINITY, (newest, atMs) =>
      Math.max(newest, atMs),
    );
    const weeks = backfillWeeks({
      anchorAtMs,
      oldestAtMs: Array.reduce(times, anchorAtMs, (oldest, atMs) => Math.min(oldest, atMs)),
    });

    const runs = yield* Effect.forEach(circlesOf(script), (circle) =>
      Effect.map(
        replayCircle(
          {
            circle,
            messages: Array.filter(history, ({ id }) => HashSet.has(circle.memberIds, id)),
            retrieve,
            batch,
            streamWindow,
            anchorAtMs,
            place,
          },
          weeks,
        ),
        ({ state }) => [circle, state] as const,
      ),
    );

    return {
      scriptId: script.id,
      timelines: Array.flatMap(runs, ([circle, state]) => timelinesOf(circle, state)),
      batches: Array.flatMap(runs, ([, state]) => state.batches),
      violations: Array.reduce(runs, 0, (sum, [, state]) => sum + state.violations),
      escalated: Array.fromIterable(
        Array.reduce(runs, HashSet.empty<string>(), (all, [, state]) =>
          HashSet.union(all, state.escalated),
        ),
      ),
    } satisfies SimulationResult;
  });
