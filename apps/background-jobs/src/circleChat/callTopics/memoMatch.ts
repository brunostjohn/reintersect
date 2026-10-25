import type { VoiceMemoSummary } from "@reintersect/voice";
import type { TitledCard, TopicAgreement, TopicPlan } from "#circleChat/callTopics/match";
import type { DormantHit, DormantQuery } from "#circleChat/load/retrieval";
import { Array, type HashSet, Option, Order, pipe } from "effect";
import { matchTopic } from "#circleChat/callTopics/match";

const topicRef = (index: number) => `topic-${index}`;

const TOPIC_REF = /^topic-(\d+)$/u;

const topicIndexOf = (messageId: string) =>
  pipe(
    Option.fromNullable(TOPIC_REF.exec(messageId)),
    Option.flatMap(([, index]) => Option.fromNullable(index)),
    Option.map((index) => Number.parseInt(index, 10)),
  );

export const memoTopicQueries = (summary: VoiceMemoSummary) =>
  Array.map(
    summary.topics,
    (topic, index): DormantQuery => ({
      messageId: topicRef(index),
      text: Array.join([topic.title, topic.summary], "\n"),
    }),
  );

const byScore = Order.mapInput(Order.reverse(Order.number), ({ score }: DormantHit) => score);

export interface MainTopicOptions {
  readonly hits: ReadonlyArray<DormantHit>;
  readonly filedPostId: Option.Option<string>;
  readonly topicCount: number;
}

export interface MainTopic {
  readonly index: number;
  readonly matched: boolean;
}

export const mainTopic = ({ hits, filedPostId, topicCount }: MainTopicOptions) =>
  Option.map(filedPostId, (postId) =>
    pipe(
      hits,
      Array.filter((hit) => hit.postId === postId),
      Array.sort(byScore),
      Array.findFirst(({ messageId }) => topicIndexOf(messageId)),
      Option.filter((index) => index < topicCount),
      Option.match({
        onNone: (): MainTopic => ({ index: 0, matched: false }),
        onSome: (index): MainTopic => ({ index, matched: true }),
      }),
    ),
  );

interface MemoAgreement extends TopicAgreement {
  readonly topicIndex: Option.Option<number>;
}

const memoAgreements = (summary: VoiceMemoSummary, transcriptRevision: number) =>
  Array.filterMap(summary.items, (item, itemIndex) =>
    item.kind === "agreement"
      ? Option.some<MemoAgreement>({
          itemId: `r${transcriptRevision}-${itemIndex}`,
          statement: item.text,
          topicIndex: Array.findFirstIndex(summary.topics, ({ segmentSeqs }) =>
            Array.contains(segmentSeqs, item.segmentSeq),
          ),
        })
      : Option.none(),
  );

const asAgreement = ({ itemId, statement }: MemoAgreement): TopicAgreement => ({
  itemId,
  statement,
});

export interface PlanMemoTopicsOptions {
  readonly summary: VoiceMemoSummary;
  readonly transcriptRevision: number;
  readonly hits: ReadonlyArray<DormantHit>;
  readonly liveIds: HashSet.HashSet<string>;
  readonly titled: ReadonlyArray<TitledCard>;
  readonly filedPostId: Option.Option<string>;
}

export const planMemoTopics = ({
  summary,
  transcriptRevision,
  hits,
  liveIds,
  titled,
  filedPostId,
}: PlanMemoTopicsOptions) => {
  const main = mainTopic({ hits, filedPostId, topicCount: summary.topics.length });
  const agreements = memoAgreements(summary, transcriptRevision);
  const plans = Array.map(
    summary.topics,
    (topic, index): TopicPlan => ({
      index,
      title: topic.title,
      match: matchTopic({ index, title: topic.title, hits, liveIds, titled }),
      agreements: Array.map(
        Array.filter(agreements, ({ topicIndex }) => Option.contains(topicIndex, index)),
        asAgreement,
      ),
    }),
  );
  const staysHere = ({ index, match }: TopicPlan) =>
    Option.exists(main, (topic) => topic.index === index) ||
    Option.exists(match, (postId) => Option.contains(filedPostId, postId));
  const [fanOut, kept] = Array.partition(plans, staysHere);
  const keptIndexes = Array.map(kept, ({ index }) => index);

  return {
    main,
    fanOut,
    ownAgreements: Option.match(filedPostId, {
      onNone: () => [],
      onSome: () =>
        Array.map(
          Array.filter(agreements, ({ topicIndex }) =>
            Option.match(topicIndex, {
              onNone: () => true,
              onSome: (index) => Array.contains(keptIndexes, index),
            }),
          ),
          asAgreement,
        ),
    }),
  };
};
