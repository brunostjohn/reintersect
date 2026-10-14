import type { ChatMessage } from "#contract/index";
import type { TargetCandidates, TuningExample } from "#scorer/index";
import type { ChatScript } from "#script/index";
import type {
  CircleScript,
  LabelEntry,
  Retriever,
  SimilarityFactory,
  SimulationConfig,
} from "./types.ts";
import { Array, Duration, HashSet, Option, pipe } from "effect";
import { newConversationRef, SMALLTALK } from "#contract/index";
import { tier0 } from "#rules/index";
import { assembleCandidates, linkCandidates } from "#scorer/index";
import { LINK_BATCH_MAX_COUNT, LINK_BATCH_MAX_WAIT, LINK_BATCH_QUIET } from "#window/index";
import { buildCards } from "./cards.ts";
import { CASCADE_SIMULATION } from "./config.ts";
import { requestLabels } from "./labels.ts";
import { circleStream } from "./passes.ts";
import { circlesOf } from "./simulate.ts";

export interface TeacherForcedOptions {
  readonly script: ChatScript;
  readonly similarity: SimilarityFactory;
  readonly retrieve?: Retriever;
  readonly config?: SimulationConfig;
}

export const linkBatchesOf = <A extends { readonly atMs: number }>(messages: ReadonlyArray<A>) =>
  Array.reduce(messages, Array.empty<Array.NonEmptyReadonlyArray<A>>(), (batches, message) =>
    pipe(
      Array.last(batches),
      Option.filter(
        (open) =>
          open.length < LINK_BATCH_MAX_COUNT &&
          message.atMs - Array.headNonEmpty(open).atMs <= Duration.toMillis(LINK_BATCH_MAX_WAIT) &&
          message.atMs - Array.lastNonEmpty(open).atMs <= Duration.toMillis(LINK_BATCH_QUIET),
      ),
      Option.match({
        onNone: () => [...batches, Array.of(message)],
        onSome: (open) => [...Array.dropRight(batches, 1), Array.append(open, message)],
      }),
    ),
  );

const goldEntries = (circle: CircleScript, ids: ReadonlyArray<string>) =>
  new Map(
    Array.filterMap(ids, (id) =>
      Option.map(
        Option.fromNullable(circle.gold.get(id)),
        (gold): readonly [string, LabelEntry] => [
          id,
          {
            conversation: Option.some(gold),
            confidence: 1,
            provisional: false,
            pinned: true,
            overridable: false,
            arrivedAtMs: circle.arrivals.get(id) ?? 0,
          },
        ],
      ),
    ),
  );

interface CorrectKeysOptions {
  readonly circle: CircleScript;
  readonly target: TargetCandidates;
  readonly batch: ReadonlyArray<ChatMessage>;
  readonly seen: HashSet.HashSet<string>;
}

const correctKeys = ({ circle, target, batch, seen }: CorrectKeysOptions) => {
  const gold = circle.gold.get(target.message.id) ?? SMALLTALK;
  const inBatch = Array.filterMap(Array.take(batch, target.position), (earlier, index) =>
    Option.liftPredicate(newConversationRef(index), () => circle.gold.get(earlier.id) === gold),
  );
  const offered = Array.some(target.candidates, ({ key }) => key === gold);
  const opens =
    gold !== SMALLTALK && !HashSet.has(seen, gold) && !Array.isNonEmptyReadonlyArray(inBatch);

  return [...(offered || gold === SMALLTALK ? [gold] : []), ...inBatch, ...(opens ? ["new"] : [])];
};

const circleExamples = (options: TeacherForcedOptions, circle: CircleScript) => {
  const config = options.config ?? CASCADE_SIMULATION;
  const implicit = Array.filter(
    circle.messages,
    ({ pane, threadRootId }) => !pane && threadRootId === undefined,
  );

  return Array.flatMap(linkBatchesOf(implicit), (batch) => {
    const flushAtMs = Array.lastNonEmpty(batch).atMs;
    const stream = circleStream(circle, flushAtMs);
    const batchIds = HashSet.fromIterable(Array.map(batch, ({ id }) => id));
    const earlier = Array.filter(
      stream,
      ({ id }) =>
        (circle.arrivals.get(id) ?? 0) < Array.headNonEmpty(batch).atMs &&
        !HashSet.has(batchIds, id),
    );
    const entries = goldEntries(
      circle,
      Array.map(earlier, ({ id }) => id),
    );
    const labels = requestLabels(entries);
    const { live, dormant } = buildCards({
      messages: earlier,
      labels: entries,
      nowMs: circle.startMs + flushAtMs,
      liveWindow: config.liveWindow,
    });
    const targets = Array.filter(stream, ({ id }) => HashSet.has(batchIds, id));
    const retrieved = Option.match(Option.fromNullable(options.retrieve), {
      onNone: () => [],
      onSome: (retrieve) => retrieve({ targets, live, dormant }),
    });
    const cards = assembleCandidates({ live, retrieved });
    const liveCards = Array.filter(cards, ({ candidateSource }) => candidateSource === "live");
    const unruled = Array.filter(targets, (message) =>
      Option.isNone(
        tier0({ message, liveCards, context: { recent: earlier, labels, anchors: new Map() } }),
      ),
    );
    const seen = HashSet.fromIterable(
      Array.filterMap(earlier, ({ id }) => Option.fromNullable(circle.gold.get(id))),
    );

    return Array.map(
      linkCandidates({
        targets: unruled,
        stream: [...earlier, ...targets],
        cards,
        labels,
        similarity: options.similarity({ cards, stream: earlier, labels }),
      }),
      (target): TuningExample => ({
        messageId: target.message.id,
        candidates: target.candidates,
        correct: correctKeys({ circle, target, batch: unruled, seen }),
      }),
    );
  });
};

export const teacherForcedExamples = (options: TeacherForcedOptions) =>
  Array.flatMap(circlesOf(options.script), (circle) => circleExamples(options, circle));
