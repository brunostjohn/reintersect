import type { CorpusJudgeClusterEntry, StoriesCorpus } from "#evals/stories/corpus/types";
import type { SourceLabel } from "#stories/assign/types";
import type { ThemeJudgeUnit } from "#stories/themes/judgeSchemas";
import type { DetectionCluster, DetectionRoom } from "#stories/themes/types";
import { Array, HashMap, HashSet, Option, Order, pipe, Record, String } from "effect";
import { corpusMessageUnitText } from "#evals/stories/corpus/memos";
import { CallPlace } from "#stories/access/types";
import { judgeableStories, nearestStoryIds } from "#stories/themes/judgeInput";
import {
  agentChatUnitKey,
  callUnitKey,
  codingSessionUnitKey,
  conversationUnitKey,
  dmWindowUnitKey,
} from "#stories/units/types";

const UNTITLED = "Untitled";

const TOP_ENTITIES = 5;

const present = (text: string) => Option.liftPredicate(text, String.isNonEmpty);

const titled = (title: Option.Option<string>) => Option.getOrElse(title, () => UNTITLED);

const circleName = (corpus: StoriesCorpus, teamId: string) =>
  Option.map(
    Array.findFirst(corpus.circles, (circle) => circle.id === teamId),
    ({ name }) => name,
  );

export const corpusSourceLabels = (corpus: StoriesCorpus) =>
  HashMap.fromIterable<string, SourceLabel>([
    ...Array.map(
      corpus.conversations,
      (source) =>
        [
          conversationUnitKey(source.id),
          {
            title: titled(present(source.title)),
            line: Option.orElse(source.whereStands, () => source.agreed),
            place: circleName(corpus, source.circleId),
          },
        ] as const,
    ),
    ...Array.map(corpus.calls, (source) => {
      const headline = Option.map(source.summary, (summary) => summary.headline);

      return [
        callUnitKey(source.id),
        {
          title: titled(Option.orElse(present(source.title), () => headline)),
          line: headline,
          place: CallPlace.$match(source.place, {
            Circle: ({ teamId }) => circleName(corpus, teamId),
            Pair: () => Option.none(),
          }),
        },
      ] as const;
    }),
    ...Array.map(
      corpus.agentChats,
      (source) =>
        [
          agentChatUnitKey(source.id),
          {
            title: titled(present(source.title)),
            line: present(source.summary),
            place: Option.none(),
          },
        ] as const,
    ),
    ...Array.map(
      corpus.dmSessions,
      (source) =>
        [
          dmWindowUnitKey({
            memberId: source.pair.memberAId,
            otherMemberId: source.pair.memberBId,
            firstMessageId: source.id,
          }),
          {
            title: UNTITLED,
            line: present(corpusMessageUnitText(Array.headNonEmpty(source.messages))),
            place: Option.none(),
          },
        ] as const,
    ),
    ...Array.map(
      corpus.codingSessions,
      (source) =>
        [
          codingSessionUnitKey(source.id),
          {
            title: titled(present(source.repository)),
            line: present(source.branch),
            place: Option.none(),
          },
        ] as const,
    ),
  ]);

const byCountThenKey = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ([, count]: readonly [string, number]) => count),
  Order.mapInput(Order.string, ([key]: readonly [string, number]) => key),
);

const topEntities = (entityKeys: ReadonlyArray<ReadonlyArray<string>>) =>
  pipe(
    Array.flatMap(entityKeys, (keys) => Array.dedupe(keys)),
    Array.groupBy((key) => key),
    Record.map((group) => group.length),
    Record.toEntries,
    Array.sort(byCountThenKey),
    Array.take(TOP_ENTITIES),
    Array.map(([key]) => key.slice(key.indexOf(":") + 1)),
  );

export interface CorpusJudgeClustersOptions {
  readonly room: DetectionRoom;
  readonly clusters: ReadonlyArray<DetectionCluster>;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
}

export const corpusThemeJudgeClusters = ({
  room,
  clusters,
  labels,
}: CorpusJudgeClustersOptions) => {
  const judgeable = judgeableStories(room);

  const unitOf = (unitKey: string) =>
    Option.map(HashMap.get(room.units, unitKey), ({ unit, features }): ThemeJudgeUnit => {
      const label = HashMap.get(labels, unitKey);

      return {
        id: unitKey,
        kind: unit.kind,
        title: Option.getOrElse(
          Option.map(label, ({ title }) => title),
          () => UNTITLED,
        ),
        line: Option.getOrElse(
          Option.flatMap(label, ({ line }) => line),
          () => "",
        ),
        startedAt: unit.startedAt,
        lastActivityAt: unit.lastActivityAt,
        circleName: Option.flatMap(label, ({ place }) => place),
        peopleCount: HashSet.size(HashSet.fromIterable(features.participantIds)),
      };
    });

  return Array.filterMap(clusters, (cluster) =>
    Option.map(
      Option.liftPredicate(Array.filterMap(cluster.unitKeys, unitOf), Array.isNonEmptyArray),
      (units): CorpusJudgeClusterEntry => ({
        cluster,
        judged: {
          units,
          entities: topEntities(
            Array.filterMap(cluster.unitKeys, (unitKey) =>
              Option.map(HashMap.get(room.units, unitKey), ({ features }) => features.entityKeys),
            ),
          ),
          storyIds: nearestStoryIds(cluster, judgeable),
        },
      }),
    ),
  );
};
