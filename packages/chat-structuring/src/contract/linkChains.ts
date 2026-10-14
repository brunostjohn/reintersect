import type { LinkOutput, LinkScore } from "./placementTasks.ts";
import { Array, Option, pipe } from "effect";
import { newConversationKey, newConversationRef } from "./candidates.ts";
import { NEW_CONVERSATION } from "./primitives.ts";

const IN_BATCH_KEY = /^\d+$/;

export interface ResolvedLink {
  readonly messageId: string;
  readonly position: number;
  readonly choice: Option.Option<LinkScore>;
  readonly conversation: Option.Option<string>;
  readonly score: number;
  readonly inBatchRef: Option.Option<string>;
}

export const inBatchPosition = (candidate: string) =>
  pipe(
    newConversationKey(candidate),
    Option.filter((key) => IN_BATCH_KEY.test(key)),
    Option.map(Number),
  );

const isAllowedAt =
  (position: number) =>
  ({ candidate }: LinkScore) =>
    Option.match(inBatchPosition(candidate), {
      onNone: () => true,
      onSome: (earlier) => earlier < position,
    });

const bestScore = (scores: ReadonlyArray<LinkScore>) =>
  Array.reduce(scores, Option.none<LinkScore>(), (top, next) =>
    Option.match(top, {
      onNone: () => Option.some(next),
      onSome: (current) => (next.score > current.score ? Option.some(next) : top),
    }),
  );

const resolveChoice =
  (resolved: ReadonlyArray<ResolvedLink>, position: number) =>
  ({ candidate }: LinkScore) => {
    if (candidate === NEW_CONVERSATION) return Option.some(newConversationRef(position));

    return Option.match(inBatchPosition(candidate), {
      onNone: () => Option.some(candidate),
      onSome: (earlier) =>
        Option.flatMap(Array.get(resolved, earlier), ({ conversation }) => conversation),
    });
  };

export const resolveInBatchChains = ({ results }: LinkOutput) =>
  Array.reduce(results, Array.empty<ResolvedLink>(), (resolved, result, position) => {
    const choice = bestScore(Array.filter(result.scores, isAllowedAt(position)));

    return [
      ...resolved,
      {
        messageId: result.messageId,
        position,
        choice,
        conversation: Option.flatMap(choice, resolveChoice(resolved, position)),
        score: Option.match(choice, { onNone: () => 0, onSome: ({ score }) => score }),
        inBatchRef: pipe(
          choice,
          Option.map(({ candidate }) => candidate),
          Option.filter((candidate) => Option.isSome(inBatchPosition(candidate))),
        ),
      },
    ];
  });

export const INLINE_REPLY_NEW_OVERRIDE = 0.85;

export interface ReplyPrior {
  readonly conversation: string;
  readonly confidence: number;
}

export interface ApplyReplyPriorsOptions {
  readonly output: LinkOutput;
  readonly priors: ReadonlyMap<string, ReplyPrior>;
  readonly threshold?: number;
}

export const applyReplyPriors = ({
  output,
  priors,
  threshold = INLINE_REPLY_NEW_OVERRIDE,
}: ApplyReplyPriorsOptions): LinkOutput => ({
  results: Array.map(output.results, (result) =>
    Option.match(Option.fromNullable(priors.get(result.messageId)), {
      onNone: () => result,
      onSome: (prior) => {
        const fresh = pipe(
          Array.findFirst(result.scores, ({ candidate }) => candidate === NEW_CONVERSATION),
          Option.map(({ score }) => score),
          Option.getOrElse(() => 0),
        );
        const scores =
          fresh >= threshold
            ? [{ candidate: NEW_CONVERSATION, score: fresh }]
            : [{ candidate: prior.conversation, score: prior.confidence }];

        return { messageId: result.messageId, scores };
      },
    }),
  ),
});
