import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type {
  BatchLog,
  CandidateLog,
  MessageTimeline,
  SimulationResult,
} from "@reintersect/chat-structuring/simulate";
import type {
  CorpusSelection,
  RetrievalRow,
  ScorerStream,
  StreamPrediction,
} from "#evals/structuring/types";
import { chatMessagesAt, scriptMessages } from "@reintersect/chat-structuring/script";
import { Array, Option, Order, Record } from "effect";
import { goldAt, labelAt, snapshotsOf } from "#evals/structuring/assign/labels";
import { ircStemOf } from "#evals/structuring/irc/convert";

export const SCORER_CORPUS = {
  fixtures: "fixtures",
  interleave: "interleave",
  irc: "irc-ubuntu",
} as const;

export const FIXTURES_SPLIT = "dev";

export const PREDICTION_PASSES = ["final", "arrival", "recheck"] as const;

export type PredictionPass = (typeof PREDICTION_PASSES)[number];

export interface StreamOptions {
  readonly selection: CorpusSelection;
  readonly script: ChatScript;
}

export const streamIdOf = ({ selection, script }: StreamOptions, circleId: string) => {
  if (selection.corpus === "irc") return `${SCORER_CORPUS.irc}:${ircStemOf(script.id)}`;

  const base = `${SCORER_CORPUS[selection.corpus]}:${script.id}`;

  return script.circles.length === 1 ? base : `${base}/${circleId}`;
};

export const SCORER_ACCEPTS_EDITED_AT = true;

const contractMessage = ({ editedAt, ...message }: ChatMessage): ChatMessage =>
  SCORER_ACCEPTS_EDITED_AT && editedAt !== undefined ? { ...message, editedAt } : message;

export const goldStreams = (options: StreamOptions) => {
  const { selection, script } = options;
  const gold = goldAt(script);
  const circleOf = new Map(
    Array.map(scriptMessages(script), ({ id, circleId }) => [id, circleId] as const),
  );
  const people = Record.fromEntries(
    Array.map(script.people, ({ id, name }) => [id, name] as const),
  );

  return Array.map(script.circles, ({ id: circleId }): ScorerStream => {
    const messages = Array.filter(
      chatMessagesAt(script, Number.POSITIVE_INFINITY),
      ({ id }) => circleOf.get(id) === circleId,
    );

    return {
      streamId: streamIdOf(options, circleId),
      corpus: SCORER_CORPUS[selection.corpus],
      split: selection.corpus === "irc" ? selection.split : FIXTURES_SPLIT,
      messages: Array.map(messages, contractMessage),
      scoredFrom: 0,
      gold: Record.fromEntries(
        Array.map(messages, ({ id }) => [id, gold(id, Number.POSITIVE_INFINITY)] as const),
      ),
      people,
    };
  });
};

const labelFor = (timeline: MessageTimeline, pass: PredictionPass) => {
  const snapshots = snapshotsOf(timeline);

  if (pass === "arrival") return labelAt(timeline, snapshots.arrival);
  if (pass === "recheck") return labelAt(timeline, snapshots.recheck);

  return labelAt(timeline, Number.POSITIVE_INFINITY);
};

export interface PredictionOptions extends StreamOptions {
  readonly result: SimulationResult;
  readonly pipeline: string;
  readonly pass: PredictionPass;
}

export const predictionRows = (options: PredictionOptions) => {
  const { script, result, pipeline, pass } = options;
  const timelines = Array.groupBy(result.timelines, ({ circleId }) => circleId);

  return Array.map(
    script.circles,
    ({ id: circleId }): StreamPrediction => ({
      streamId: streamIdOf(options, circleId),
      system: `${pipeline}:${pass}`,
      assignments: Record.fromEntries(
        Array.filterMap(
          Option.getOrElse(Record.get(timelines, circleId), () => []),
          (timeline) =>
            Option.map(labelFor(timeline, pass), (label) => [timeline.messageId, label] as const),
        ),
      ),
    }),
  );
};

const byRank = Order.mapInput(Order.number, (candidate: CandidateLog) =>
  Option.getOrElse(candidate.retrievalRank, () => 0),
);

const goldIds = (candidates: ReadonlyArray<CandidateLog>) =>
  Array.dedupe(Array.getSomes(Array.map(candidates, (candidate: CandidateLog) => candidate.gold)));

export interface RetrievalRowOptions extends StreamOptions {
  readonly batches: ReadonlyArray<BatchLog>;
}

const retrievedOf = (batch: BatchLog) =>
  goldIds(
    Array.sort(
      Array.filter(batch.candidates, (candidate: CandidateLog) => candidate.source === "retrieved"),
      byRank,
    ),
  );

export const retrievalRows = (options: RetrievalRowOptions) =>
  Array.flatMap(
    Array.filter(options.batches, (batch: BatchLog) => batch.pass === "place"),
    (batch: BatchLog): ReadonlyArray<RetrievalRow> =>
      Array.map(batch.targetIds, (messageId: string) => ({
        streamId: streamIdOf(options, batch.circleId),
        messageId,
        candidateIds: goldIds(batch.candidates),
        ...(batch.dormantSearch ? { retrievedIds: retrievedOf(batch) } : {}),
      })),
  );
