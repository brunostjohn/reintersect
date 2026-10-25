import type { CallSummary, CallSummaryTopic } from "@reintersect/calls";
import type { DormantHit, DormantQuery } from "#circleChat/load/retrieval";
import { callSummaryItemText } from "@reintersect/calls";
import { Array, HashSet, Option, Order, pipe, String } from "effect";
import { normalizeVoiceTitle } from "#chatImport/titleVoiceCheck";

export const CALL_TOPIC_MATCH_SCORE = 0.8;

export const CALL_TOPIC_SEARCH_LIMIT = 3;

export interface TopicAgreement {
  readonly itemId: string;
  readonly statement: string;
}

export interface TopicPlan {
  readonly index: number;
  readonly title: string;
  readonly match: Option.Option<string>;
  readonly agreements: ReadonlyArray<TopicAgreement>;
}

export interface TitledCard {
  readonly id: string;
  readonly titleText: string;
}

const topicRef = (index: number) => `topic-${index}`;

export const topicQueries = (summary: CallSummary) =>
  Array.map(
    summary.topics,
    (topic, index): DormantQuery => ({
      messageId: topicRef(index),
      text: Array.join([topic.title, ...Array.map(topic.items, callSummaryItemText)], "\n"),
    }),
  );

const byScore = Order.mapInput(Order.reverse(Order.number), ({ score }: DormantHit) => score);

const titleKey = (title: string) => String.toLowerCase(normalizeVoiceTitle(title));

export const matchTopicTitle = (title: string, titled: ReadonlyArray<TitledCard>) =>
  pipe(
    Option.liftPredicate(titleKey(title), String.isNonEmpty),
    Option.flatMap((key) =>
      Array.findFirst(titled, ({ titleText }) => titleKey(titleText) === key),
    ),
    Option.map(({ id }) => id),
  );

export interface MatchTopicOptions {
  readonly index: number;
  readonly title: string;
  readonly hits: ReadonlyArray<DormantHit>;
  readonly liveIds: HashSet.HashSet<string>;
  readonly titled: ReadonlyArray<TitledCard>;
}

export const matchTopic = ({ index, title, hits, liveIds, titled }: MatchTopicOptions) =>
  Option.orElse(matchTopicTitle(title, titled), () =>
    pipe(
      hits,
      Array.filter(
        ({ messageId, postId, score }) =>
          messageId === topicRef(index) &&
          HashSet.has(liveIds, postId) &&
          score >= CALL_TOPIC_MATCH_SCORE,
      ),
      Array.sort(byScore),
      Array.head,
      Option.map(({ postId }) => postId),
    ),
  );

export interface TopicAgreementsOptions {
  readonly topic: CallSummaryTopic;
  readonly index: number;
  readonly transcriptVersion: number;
}

export const topicAgreements = ({ topic, index, transcriptVersion }: TopicAgreementsOptions) =>
  Array.filterMap(topic.items, (item, itemIndex) =>
    item._tag === "agreement"
      ? Option.some<TopicAgreement>({
          itemId: `t${transcriptVersion}-${index}-${itemIndex}`,
          statement: item.text,
        })
      : Option.none(),
  );

export interface PlanTopicsOptions {
  readonly summary: CallSummary;
  readonly transcriptVersion: number;
  readonly hits: ReadonlyArray<DormantHit>;
  readonly liveIds: HashSet.HashSet<string>;
  readonly titled: ReadonlyArray<TitledCard>;
  readonly ownPostId: Option.Option<string>;
}

export const planTopics = ({
  summary,
  transcriptVersion,
  hits,
  liveIds,
  titled,
  ownPostId,
}: PlanTopicsOptions) =>
  Array.map(
    summary.topics,
    (topic, index): TopicPlan => ({
      index,
      title: topic.title,
      match: Option.filter(ownPostId, () => index === 0).pipe(
        Option.orElse(() => matchTopic({ index, title: topic.title, hits, liveIds, titled })),
      ),
      agreements: topicAgreements({ topic, index, transcriptVersion }),
    }),
  );
