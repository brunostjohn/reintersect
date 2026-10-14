import type { CallSummary, CallSummaryTopic } from "@reintersect/calls";
import type { DormantHit, DormantQuery } from "#circleChat/load/retrieval";
import { callSummaryItemText } from "@reintersect/calls";
import { Array, HashSet, Option, Order, pipe } from "effect";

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

export interface MatchTopicOptions {
  readonly index: number;
  readonly hits: ReadonlyArray<DormantHit>;
  readonly liveIds: HashSet.HashSet<string>;
}

export const matchTopic = ({ index, hits, liveIds }: MatchTopicOptions) =>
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
}

export const planTopics = ({ summary, transcriptVersion, hits, liveIds }: PlanTopicsOptions) =>
  Array.map(
    summary.topics,
    (topic, index): TopicPlan => ({
      index,
      title: topic.title,
      match: matchTopic({ index, hits, liveIds }),
      agreements: topicAgreements({ topic, index, transcriptVersion }),
    }),
  );
