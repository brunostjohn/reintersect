import type { EvidenceDraft, EvidenceMoment, MessageCandidate, WaitingOnMember } from "./types.ts";
import { Array, DateTime, Duration, HashSet, Order, pipe, Record } from "effect";
import { STORY_EVIDENCE_KINDS } from "#stories/write/types";

export const STORY_EVIDENCE_MESSAGE_CAP = 60;

export const STORY_EVIDENCE_KEY_PREFIX = "e";

export const MESSAGE_RECENCY_WEIGHT = 1;

export const MESSAGE_REPLY_WEIGHT = 0.08;

export const MESSAGE_REACTION_WEIGHT = 0.05;

export const MESSAGE_ENGAGEMENT_COUNT_CAP = 5;

export const MESSAGE_MOMENT_WEIGHT = 0.5;

export const MESSAGE_WAITING_ON_WEIGHT = 0.3;

export const MESSAGE_MOMENT_WINDOW = Duration.minutes(30);

const MOMENT_WINDOW_MS = Duration.toMillis(MESSAGE_MOMENT_WINDOW);

export interface RankMessagesOptions {
  readonly messages: ReadonlyArray<MessageCandidate>;
  readonly moments: ReadonlyArray<EvidenceMoment>;
  readonly waitingOn: ReadonlyArray<WaitingOnMember>;
}

interface ScoredMessage {
  readonly draft: EvidenceDraft;
  readonly score: number;
}

export const evidenceOrder = Order.combineAll([
  Order.reverse(Order.mapInput(DateTime.Order, (draft: EvidenceDraft) => draft.at)),
  Order.mapInput(Order.number, (draft: EvidenceDraft) => STORY_EVIDENCE_KINDS.indexOf(draft.kind)),
  Order.mapInput(Order.string, (draft: EvidenceDraft) => draft.id),
]);

const candidateOrder = Order.mapInput(
  evidenceOrder,
  (candidate: MessageCandidate) => candidate.draft,
);

const scoreOrder = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (scored: ScoredMessage) => scored.score)),
  Order.mapInput(evidenceOrder, (scored: ScoredMessage) => scored.draft),
);

const waitingKey = ({ postId, memberId }: WaitingOnMember) => `${postId}\u0000${memberId}`;

const engagement = (count: number) => Math.min(count, MESSAGE_ENGAGEMENT_COUNT_CAP);

const nearMoment = (moments: ReadonlyArray<EvidenceMoment>, candidate: MessageCandidate) =>
  Array.some(
    moments,
    (moment) =>
      moment.postId === candidate.postId &&
      (Array.contains(moment.messageIds, candidate.messageId) ||
        Math.abs(DateTime.toEpochMillis(moment.at) - DateTime.toEpochMillis(candidate.draft.at)) <=
          MOMENT_WINDOW_MS),
  );

export const rankMessages = ({ messages, moments, waitingOn }: RankMessagesOptions) => {
  const waiting = HashSet.fromIterable(Array.map(waitingOn, waitingKey));
  const newestFirst = Array.sort(messages, candidateOrder);
  const span = Math.max(newestFirst.length - 1, 1);

  const scored = Array.map(newestFirst, (candidate, index) => {
    const authorWaiting = Array.some(
      Array.fromNullable(candidate.draft.authorMemberId),
      (memberId) => HashSet.has(waiting, waitingKey({ postId: candidate.postId, memberId })),
    );

    return {
      draft: candidate.draft,
      score:
        MESSAGE_RECENCY_WEIGHT * (1 - index / span) +
        MESSAGE_REPLY_WEIGHT * engagement(candidate.replyCount) +
        MESSAGE_REACTION_WEIGHT * engagement(candidate.reactionCount) +
        (nearMoment(moments, candidate) ? MESSAGE_MOMENT_WEIGHT : 0) +
        (authorWaiting ? MESSAGE_WAITING_ON_WEIGHT : 0),
    };
  });

  return pipe(
    Array.sort(scored, scoreOrder),
    Array.take(STORY_EVIDENCE_MESSAGE_CAP),
    Array.map(({ draft }) => draft),
  );
};

export const keepNewestPerSource = (drafts: ReadonlyArray<EvidenceDraft>, limit: number) =>
  pipe(
    Array.groupBy(drafts, ({ sourceKey }) => sourceKey),
    Record.values,
    Array.flatMap((group) => Array.take(Array.sort(group, evidenceOrder), limit)),
  );

export const keyEvidence = (drafts: ReadonlyArray<EvidenceDraft>) =>
  pipe(
    Array.dedupeWith(drafts, (left, right) => left.id === right.id),
    Array.sort(evidenceOrder),
    Array.map((draft, index) => ({
      key: `${STORY_EVIDENCE_KEY_PREFIX}${index + 1}`,
      kind: draft.kind,
      provenance: draft.provenance,
      gate: draft.gate,
      at: draft.at,
      authorMemberId: draft.authorMemberId,
      ...(draft.authorName === undefined ? {} : { authorName: draft.authorName }),
      sourceKey: draft.sourceKey,
      excerpt: draft.excerpt,
      phase: draft.phase,
      ...(draft.speakers === undefined ? {} : { speakers: draft.speakers }),
      ...(draft.run === undefined ? {} : { run: draft.run }),
    })),
  );
