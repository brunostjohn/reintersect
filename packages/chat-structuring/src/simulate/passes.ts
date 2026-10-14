import type { CandidateCard, ChatMessage } from "#contract/index";
import type {
  CircleScript,
  CircleState,
  PassTimes,
  PlacementRequest,
  SimulateOptions,
  SimulationConfig,
  SimulationPass,
} from "./types.ts";
import { Array, Duration, Effect, HashSet, Option } from "effect";
import { assembleCandidates } from "#scorer/index";
import { chatMessagesAt } from "#script/index";
import { LINK_BATCH_MAX_COUNT } from "#window/index";
import { applyResult, logBatch } from "./apply.ts";
import { buildCards } from "./cards.ts";
import { isFrozen, isUnsettled, requestLabels } from "./labels.ts";

export interface PassContext<E, R> {
  readonly circle: CircleScript;
  readonly options: SimulateOptions<E, R>;
  readonly config: SimulationConfig;
}

const NO_PASSES: PassTimes = { place: Option.none(), batch: Option.none(), recheck: Option.none() };

export const circleStream = (circle: CircleScript, atMs: number) =>
  Array.filter(chatMessagesAt(circle.script, atMs), ({ id }) => HashSet.has(circle.memberIds, id));

interface ChunkOptions<E, R> {
  readonly context: PassContext<E, R>;
  readonly state: CircleState;
  readonly pass: SimulationPass;
  readonly atMs: number;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly chunk: Array.NonEmptyReadonlyArray<ChatMessage>;
}

const requestFor = <E, R>({ context, state, pass, atMs, stream, chunk }: ChunkOptions<E, R>) => {
  const { circle, config, options } = context;
  const indexOf = (message: ChatMessage) =>
    Option.getOrElse(
      Array.findFirstIndex(stream, ({ id }) => id === message.id),
      () => 0,
    );
  const first = indexOf(Array.headNonEmpty(chunk));
  const last = indexOf(Array.lastNonEmpty(chunk));
  const windowStart = Math.max(0, first - config.streamWindow);
  const { live, dormant } = buildCards({
    messages: stream,
    labels: state.labels,
    acts: circle.acts,
    nowMs: circle.startMs + atMs,
    liveWindow: config.liveWindow,
  });
  const retrieved = Option.match(Option.fromNullable(options.retrieve), {
    onNone: () => Array.empty<CandidateCard>(),
    onSome: (retrieve) => retrieve({ targets: chunk, live, dormant }),
  });
  const request: PlacementRequest = {
    scriptId: circle.script.id,
    circleId: circle.circleId,
    batchId: `${circle.circleId}:${pass}:${state.counter}`,
    pass,
    atMs,
    targets: chunk,
    stream: Array.take(Array.drop(stream, windowStart), last + 1 - windowStart),
    lookahead: pass === "recheck" ? Array.take(Array.drop(stream, last + 1), config.lookahead) : [],
    cards: assembleCandidates({ live, retrieved }),
    labels: requestLabels(state.labels),
    anchors: state.anchors,
  };

  return { request, dormant, dormantSearch: options.retrieve !== undefined };
};

interface MarkPassOptions {
  readonly state: CircleState;
  readonly ids: ReadonlyArray<string>;
  readonly pass: SimulationPass;
  readonly atMs: number;
}

const markPass = ({ state, ids, pass, atMs }: MarkPassOptions) => {
  const first = (seen: Option.Option<number>, own: SimulationPass) =>
    own === pass ? Option.orElse(seen, () => Option.some(atMs)) : seen;

  return new Map([
    ...state.passTimes,
    ...Array.map(ids, (id) => {
      const times = state.passTimes.get(id) ?? NO_PASSES;
      const marked: PassTimes = {
        place: first(times.place, "place"),
        batch: first(times.batch, "batch"),
        recheck: first(times.recheck, "recheck"),
      };

      return [id, marked] as const;
    }),
  ]);
};

const runChunk = <E, R>(options: ChunkOptions<E, R>) =>
  Effect.gen(function* () {
    const { context, state, pass, atMs, chunk } = options;
    const { circle, config } = context;
    const { request, dormant, dormantSearch } = requestFor(options);

    const result = yield* context.options.place(request);
    const applied = applyResult({ circle, state, request, result, config });
    const ids = Array.map(chunk, ({ id }) => id);
    const unsettled = Array.filter(ids, (id) =>
      isUnsettled(Option.fromNullable(applied.labels.get(id))),
    );

    return {
      ...state,
      labels: applied.labels,
      changes: [...state.changes, ...applied.changes],
      counter: applied.counter + 1,
      violations: state.violations + applied.ignored,
      escalated: HashSet.union(state.escalated, HashSet.fromIterable(result.escalated)),
      passTimes: markPass({ state, ids, pass, atMs }),
      batches: [
        ...state.batches,
        logBatch({
          circle,
          state,
          request,
          dormant,
          dormantSearch,
          result,
          ignored: applied.ignored,
        }),
      ],
      pendingBatch:
        pass === "place"
          ? [
              ...state.pendingBatch,
              ...Array.map(unsettled, (id) => ({ id, order: circle.order.get(id) ?? 0, atMs })),
            ]
          : state.pendingBatch,
      rechecks:
        pass === "place" && Array.isNonEmptyReadonlyArray(unsettled)
          ? [
              ...state.rechecks,
              { atMs: atMs + Duration.toMillis(config.recheckDelay), ids: unsettled },
            ]
          : state.rechecks,
    };
  });

export interface RunPassOptions<E, R> {
  readonly context: PassContext<E, R>;
  readonly state: CircleState;
  readonly pass: SimulationPass;
  readonly atMs: number;
  readonly ids: ReadonlyArray<string>;
}

export const runPass = <E, R>({ context, state, pass, atMs, ids }: RunPassOptions<E, R>) => {
  const { circle, config } = context;
  const wanted = HashSet.fromIterable(ids);
  const stream = circleStream(circle, atMs);
  const targets = Array.filter(
    stream,
    ({ id }) =>
      HashSet.has(wanted, id) &&
      isUnsettled(Option.fromNullable(state.labels.get(id))) &&
      !isFrozen({ arrivedAtMs: circle.arrivals.get(id) ?? atMs, nowMs: atMs, config }),
  );
  const linkBatched = pass === "place" && config.place._tag === "LinkBatch";
  const size = linkBatched ? LINK_BATCH_MAX_COUNT : config.maxTargets;

  return Effect.reduce(Array.chunksOf(targets, size), state, (current, chunk) =>
    runChunk({ context, state: current, pass, atMs, stream, chunk }),
  );
};
