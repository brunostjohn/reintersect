import type { PassContext } from "./passes.ts";
import type {
  CircleScript,
  CircleState,
  LabelEntry,
  MessageTimeline,
  PassTimes,
  SimulateOptions,
} from "./types.ts";
import { Array, Effect, HashSet, Match, Option, pipe, Record } from "effect";
import { tagActs } from "#acts/index";
import { newConversationKey } from "#contract/index";
import { pinnedPlacement } from "#rules/index";
import {
  type ChatScript,
  chatMessagesAt,
  isEventKind,
  scriptMessages,
  sortByTime,
} from "#script/index";
import { CASCADE_SIMULATION } from "./config.ts";
import { applyCorrection, correctionCircle } from "./corrections.ts";
import { changeOf, goldIndex, requestLabels } from "./labels.ts";
import { runPass } from "./passes.ts";
import { nextEvent, takePlaceBatch } from "./schedule.ts";

const NO_PASSES: PassTimes = { place: Option.none(), batch: Option.none(), recheck: Option.none() };

const INITIAL: CircleState = {
  arrived: 0,
  corrected: 0,
  pendingPlace: [],
  pendingBatch: [],
  rechecks: [],
  labels: new Map(),
  anchors: new Map(),
  changes: [],
  batches: [],
  passTimes: new Map(),
  counter: 1,
  violations: 0,
  escalated: HashSet.empty(),
};

export const circlesOf = (script: ChatScript): ReadonlyArray<CircleScript> => {
  const messages = scriptMessages(script);
  const corrections = Array.filter(sortByTime(script.events), isEventKind("correction"));
  const messageCircles = new Map(
    Array.map(messages, ({ id, circleId }) => [id, circleId] as const),
  );
  const conversationCircles = new Map(
    Array.map(script.conversations, ({ key, circleId }) => [key, circleId] as const),
  );

  const stream = chatMessagesAt(script, Number.POSITIVE_INFINITY);

  return Array.map(script.circles, ({ id: circleId }) => {
    const own = Array.filter(messages, (message) => message.circleId === circleId);
    const ownIds = HashSet.fromIterable(Array.map(own, ({ id }) => id));
    const ownStream = Array.filter(stream, ({ id }) => HashSet.has(ownIds, id));

    return {
      script,
      circleId,
      startMs: Date.parse(script.startAt),
      memberIds: ownIds,
      acts: new Map(
        Array.map(
          ownStream,
          (message, index) =>
            [
              message.id,
              tagActs({ message, context: Array.takeRight(Array.take(ownStream, index), 3) }),
            ] as const,
        ),
      ),
      arrivals: new Map(Array.map(own, ({ id, atMs }) => [id, atMs] as const)),
      order: new Map(Array.map(own, ({ id }, index) => [id, index] as const)),
      messages: own,
      corrections: Array.filter(corrections, (correction) =>
        Option.contains(
          correctionCircle({
            conversations: conversationCircles,
            messages: messageCircles,
            correction,
          }),
          circleId,
        ),
      ),
      gold: new Map(Array.map(own, ({ id, gold }) => [id, gold] as const)),
    };
  });
};

const pinExplicit = (circle: CircleScript, state: CircleState) => {
  const message = Array.unsafeGet(circle.messages, state.arrived);
  const anchors = message.pane
    ? new Map([
        ...state.anchors,
        [
          message.id,
          {
            _tag: "Pane" as const,
            conversation: goldIndex(circle, state.labels).predictedFor(message.gold),
          },
        ],
      ])
    : state.anchors;
  const placement = pipe(
    Array.findFirst(chatMessagesAt(circle.script, message.atMs), ({ id }) => id === message.id),
    Option.flatMap((chat) =>
      pinnedPlacement({
        message: chat,
        liveCards: [],
        context: { recent: [], labels: requestLabels(state.labels), anchors },
      }),
    ),
  );

  return Option.map(placement, ({ conversation }) => {
    const pinnedTo = Option.isSome(newConversationKey(conversation))
      ? `thread:${message.threadRootId ?? message.id}`
      : conversation;
    const pinnedAt = (arrivedAtMs: number): LabelEntry => ({
      conversation: Option.some(pinnedTo),
      confidence: 1,
      provisional: false,
      pinned: true,
      overridable: false,
      arrivedAtMs,
    });
    const root = Option.filter(
      Option.fromNullable(message.threadRootId),
      (rootId) => state.labels.get(rootId)?.pinned !== true,
    );
    const pins = [
      [message.id, pinnedAt(message.atMs)] as const,
      ...Option.toArray(
        Option.map(root, (rootId) => [rootId, pinnedAt(circle.arrivals.get(rootId) ?? 0)] as const),
      ),
    ];

    return {
      ...state,
      arrived: state.arrived + 1,
      anchors,
      labels: new Map([...state.labels, ...pins]),
      changes: [
        ...state.changes,
        ...Array.map(pins, ([messageId, entry]) =>
          changeOf({
            messageId,
            atMs: message.atMs,
            source: "explicit",
            entry,
            origin: "tier0:pinned",
          }),
        ),
      ],
    };
  });
};

const arrive = (circle: CircleScript, state: CircleState) => {
  const message = Array.unsafeGet(circle.messages, state.arrived);
  const queued: CircleState = {
    ...state,
    arrived: state.arrived + 1,
    pendingPlace: [
      ...state.pendingPlace,
      { id: message.id, order: state.arrived, atMs: message.atMs },
    ],
  };

  if (!message.pane && message.threadRootId === undefined) return queued;

  return Option.getOrElse(pinExplicit(circle, state), () => queued);
};

const step =
  <E, R>(context: PassContext<E, R>) =>
  (state: CircleState) => {
    const { circle, config } = context;

    return Option.match(nextEvent({ circle, state, config }), {
      onNone: () => Effect.succeed(state),
      onSome: (event) =>
        Match.value(event).pipe(
          Match.tagsExhaustive({
            Arrival: () => Effect.succeed(arrive(circle, state)),
            Correction: () =>
              Effect.succeed(
                applyCorrection({
                  circle,
                  state,
                  correction: Array.unsafeGet(circle.corrections, state.corrected),
                }),
              ),
            Place: ({ atMs }) => {
              const [batch, rest] = takePlaceBatch(state.pendingPlace, config);

              return runPass({
                context,
                state: { ...state, pendingPlace: rest },
                pass: "place",
                atMs,
                ids: Array.map(batch, ({ id }) => id),
              });
            },
            Batch: ({ atMs }) =>
              runPass({
                context,
                state: { ...state, pendingBatch: [] },
                pass: "batch",
                atMs,
                ids: Array.map(state.pendingBatch, ({ id }) => id),
              }),
            Recheck: ({ atMs }) =>
              runPass({
                context,
                state: { ...state, rechecks: Array.drop(state.rechecks, 1) },
                pass: "recheck",
                atMs,
                ids: Option.match(Array.head(state.rechecks), {
                  onNone: () => [],
                  onSome: ({ ids }) => ids,
                }),
              }),
          }),
        ),
    });
  };

const timelinesOf = (circle: CircleScript, state: CircleState) => {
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

export const simulate = <E, R>(options: SimulateOptions<E, R>) =>
  Effect.gen(function* () {
    const config = options.config ?? CASCADE_SIMULATION;

    const runs = yield* Effect.forEach(circlesOf(options.script), (circle) => {
      const context = { circle, options, config };

      return Effect.iterate(INITIAL, {
        while: (state) => Option.isSome(nextEvent({ circle, state, config })),
        body: step(context),
      }).pipe(Effect.map((state) => [circle, state] as const));
    });

    return {
      scriptId: options.script.id,
      timelines: Array.flatMap(runs, ([circle, state]) => timelinesOf(circle, state)),
      batches: Array.flatMap(runs, ([, state]) => state.batches),
      violations: Array.reduce(runs, 0, (sum, [, state]) => sum + state.violations),
      escalated: Array.fromIterable(
        Array.reduce(runs, HashSet.empty<string>(), (all, [, state]) =>
          HashSet.union(all, state.escalated),
        ),
      ),
    };
  });
