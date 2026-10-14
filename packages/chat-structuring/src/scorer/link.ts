import type { ActResult, CandidateCard, ChatMessage, LinkOutput } from "#contract/index";
import type { LabelledContext, MessageLabel } from "#rules/index";
import type { TargetContext } from "./features.ts";
import type {
  Candidate,
  ScoredCandidate,
  ScoredTarget,
  ScorerWeights,
  SimilarityModel,
} from "./types.ts";
import { Array, Option, pipe } from "effect";
import { tagActs } from "#acts/index";
import { cardCandidate } from "./features.ts";
import { inBatchCandidate, newCandidate, smalltalkCandidate } from "./pseudoCards.ts";
import { scoreCandidates } from "./score.ts";

const ACT_CONTEXT = 3;

export const messagesBefore = (stream: ReadonlyArray<ChatMessage>, message: ChatMessage) =>
  pipe(
    Array.findFirstIndex(stream, ({ id }) => id === message.id),
    Option.match({
      onNone: () => Array.filter(stream, ({ createdAt }) => createdAt < message.createdAt),
      onSome: (index) => Array.take(stream, index),
    }),
  );

export interface LinkCandidatesOptions {
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly labels: ReadonlyMap<string, MessageLabel>;
  readonly similarity: SimilarityModel;
}

export interface TargetCandidates {
  readonly message: ChatMessage;
  readonly position: number;
  readonly acts: ActResult;
  readonly candidates: ReadonlyArray<Candidate>;
}

const targetContext = (options: LinkCandidatesOptions, message: ChatMessage): TargetContext => {
  const recent = messagesBefore(options.stream, message);
  const context: LabelledContext = { recent, labels: options.labels, anchors: new Map() };

  return {
    message,
    acts: tagActs({ message, context: Array.takeRight(recent, ACT_CONTEXT) }),
    context,
    similarity: options.similarity,
  };
};

export const linkCandidates = (options: LinkCandidatesOptions) => {
  const knownReferences = Array.flatMap(options.cards, ({ references }) => references);

  return Array.map(options.targets, (message, position): TargetCandidates => {
    const target = targetContext(options, message);
    const cards = Array.map(options.cards, (card) => cardCandidate(target, card));
    const inBatch = Array.map(Array.take(options.targets, position), (earlier, index) =>
      inBatchCandidate({ target, earlier, position: index }),
    );

    return {
      message,
      position,
      acts: target.acts,
      candidates: [
        ...cards,
        ...inBatch,
        newCandidate({ target, cards, knownReferences, earlierTargets: position }),
        smalltalkCandidate(target),
      ],
    };
  });
};

export interface ScoreLinkBatchOptions extends LinkCandidatesOptions {
  readonly weights: ScorerWeights;
}

export const scoreLinkBatch = ({ weights, ...options }: ScoreLinkBatchOptions) => {
  const targets = linkCandidates(options);
  const scored = Array.map(
    targets,
    ({ message, acts, candidates }): ScoredTarget => ({
      messageId: message.id,
      acts,
      candidates: Array.zipWith(
        candidates,
        scoreCandidates(candidates, weights),
        ({ _tag, features }, { candidate, score }): ScoredCandidate => ({
          candidate,
          kind: _tag,
          score,
          features,
        }),
      ),
    }),
  );
  const output: LinkOutput = {
    results: Array.map(scored, ({ messageId, candidates }) => ({
      messageId,
      scores: Array.map(candidates, ({ candidate, score }) => ({ candidate, score })),
    })),
  };

  return { output, targets, scored };
};
