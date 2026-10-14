import type { CandidateCard, ChatMessage, ReplyPrior, ResolvedLink } from "#contract/index";
import type { MessageAnchor, MessageLabel, Placement } from "#rules/index";
import type { ScoreDecision, ScorerThresholds, ScorerWeights, SimilarityModel } from "./types.ts";
import { Array, Option, pipe } from "effect";
import {
  applyReplyPriors,
  inBatchPosition,
  NEW_CONVERSATION,
  newConversationKey,
  newConversationRef,
  resolveInBatchChains,
  sortByCreatedAt,
} from "#contract/index";
import { anchoredKey, RULE_CONFIDENCE, tier0 } from "#rules/index";
import { messagesBefore, scoreLinkBatch } from "./link.ts";
import { decide } from "./score.ts";
import { DEFAULT_SCORER_THRESHOLDS, DEFAULT_SCORER_WEIGHTS } from "./weights.ts";

export interface CascadeOptions {
  readonly batchId: string;
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly labels: ReadonlyMap<string, MessageLabel>;
  readonly anchors: ReadonlyMap<string, MessageAnchor>;
  readonly similarity: SimilarityModel;
  readonly weights?: ScorerWeights;
  readonly thresholds?: ScorerThresholds;
  readonly mode?: "all" | "firm";
  readonly fallback?: "escalate" | "bestGuess";
}

interface PriorEntry extends ReplyPrior {
  readonly provisional: boolean;
}

const withLabel = (labels: ReadonlyMap<string, MessageLabel>, placement: Placement) =>
  new Map([
    ...labels,
    [
      placement.messageId,
      {
        conversation: placement.conversation,
        confidence: placement.confidence,
        provisional: placement.provisional,
      },
    ],
  ]);

const runRules = (options: CascadeOptions, stream: ReadonlyArray<ChatMessage>) => {
  const liveCards = Array.filter(
    options.cards,
    ({ candidateSource }) => candidateSource === "live",
  );

  return Array.mapAccum(sortByCreatedAt(options.targets), options.labels, (labels, message) => {
    const placed = tier0({
      message,
      liveCards,
      context: { recent: messagesBefore(stream, message), labels, anchors: options.anchors },
      ...(options.mode === undefined ? {} : { mode: options.mode }),
    });
    const settled = Option.filter(placed, ({ overridable }) => !overridable);

    return [
      Option.match(settled, {
        onNone: () => labels,
        onSome: (placement) => withLabel(labels, placement),
      }),
      { message, settled, prior: Option.filter(placed, ({ overridable }) => overridable) },
    ] as const;
  });
};

const priorsFor = (targets: ReadonlyArray<ChatMessage>, ruled: ReadonlyMap<string, Placement>) =>
  new Map<string, PriorEntry>(
    Array.filterMap(targets, (message) => {
      const fromRule = Option.map(Option.fromNullable(ruled.get(message.id)), (placement) => ({
        conversation: placement.conversation,
        confidence: placement.confidence,
        provisional: placement.provisional,
      }));
      const fromBatch = pipe(
        Option.fromNullable(message.replyToId),
        Option.flatMap((parentId) => Array.findFirstIndex(targets, ({ id }) => id === parentId)),
        Option.map((position) => ({
          conversation: newConversationRef(position),
          confidence: RULE_CONFIDENCE.inlineReply,
          provisional: false,
        })),
      );

      return Option.map(
        Option.orElse(fromRule, () => fromBatch),
        (prior) => [message.id, prior] as const,
      );
    }),
  );

interface Judged {
  readonly link: ResolvedLink;
  readonly decision: ScoreDecision;
}

interface JudgeOptions {
  readonly resolved: ReadonlyArray<ResolvedLink>;
  readonly verdicts: ReadonlyArray<ScoreDecision>;
  readonly priors: ReadonlyMap<string, PriorEntry>;
}

const judge = ({ resolved, verdicts, priors }: JudgeOptions) =>
  Array.reduce(resolved, Array.empty<Judged>(), (judged, link) => {
    const own = verdicts[link.position] ?? "escalate";
    const kept = Option.filter(Option.fromNullable(priors.get(link.messageId)), () =>
      Option.exists(link.choice, ({ candidate }) => candidate !== NEW_CONVERSATION),
    );
    const chainHolds = Option.match(Option.flatMap(link.inBatchRef, inBatchPosition), {
      onNone: () => true,
      onSome: (earlier) => judged[earlier]?.decision === "accept",
    });
    const shaky = !chainHolds || Option.exists(kept, ({ provisional }) => provisional);
    const decision = own === "accept" && shaky ? "provisional" : own;

    return [...judged, { link, decision }];
  });

const conversationFor = (targets: ReadonlyArray<ChatMessage>, conversation: string) =>
  pipe(
    newConversationKey(conversation),
    Option.filter((key) => /^\d+$/.test(key)),
    Option.flatMap((key) => Array.get(targets, Number(key))),
    Option.match({
      onNone: () => conversation,
      onSome: (opener) => anchoredKey("msg", opener.id),
    }),
  );

interface SourceOptions {
  readonly decision: ScoreDecision;
  readonly prior: boolean;
  readonly overridden: boolean;
}

const sourceOf = ({ decision, prior, overridden }: SourceOptions) => {
  if (overridden) return "tier1:replyOverride";
  if (prior) return "tier0:inlineReply";

  return decision === "escalate" ? "tier1:fallback" : "tier1";
};

export const runCascade = (options: CascadeOptions) => {
  const thresholds = options.thresholds ?? DEFAULT_SCORER_THRESHOLDS;
  const fallback = options.fallback ?? "escalate";
  const stream = sortByCreatedAt(options.stream);
  const [labels, ruled] = runRules(options, stream);
  const ruledPlacements = Array.map(
    Array.getSomes(Array.map(ruled, ({ settled }) => settled)),
    (placement): Placement => ({
      ...placement,
      batch: Option.some({
        batchId: options.batchId,
        position: Option.none(),
        inBatchRef: Option.none(),
      }),
    }),
  );
  const targets = Array.filterMap(ruled, ({ message, settled }) =>
    Option.isNone(settled) ? Option.some(message) : Option.none(),
  );
  const priors = priorsFor(
    targets,
    new Map(
      Array.filterMap(ruled, ({ message, prior }) =>
        Option.map(prior, (placement) => [message.id, placement] as const),
      ),
    ),
  );
  const { output, scored } = scoreLinkBatch({
    targets,
    stream,
    cards: options.cards,
    labels,
    similarity: options.similarity,
    weights: options.weights ?? DEFAULT_SCORER_WEIGHTS,
  });
  const adjusted = applyReplyPriors({ output, priors });
  const verdicts = Array.map(adjusted.results, ({ scores }) => decide(scores, thresholds).decision);
  const judged = judge({ resolved: resolveInBatchChains(adjusted), verdicts, priors });
  const linked = Array.filterMap(judged, ({ link, decision }) => {
    const keep = decision !== "escalate" || fallback === "bestGuess";
    const prior = priors.has(link.messageId);
    const overridden =
      prior && Option.exists(link.choice, ({ candidate }) => candidate === NEW_CONVERSATION);

    return Option.map(
      Option.filter(link.conversation, () => keep),
      (conversation): Placement => ({
        messageId: link.messageId,
        conversation: conversationFor(targets, conversation),
        confidence: link.score,
        provisional: decision !== "accept",
        pinned: false,
        overridable: prior && !overridden,
        source: sourceOf({ decision, prior, overridden }),
        batch: Option.some({
          batchId: options.batchId,
          position: Option.some(link.position),
          inBatchRef: link.inBatchRef,
        }),
      }),
    );
  });

  return {
    placements: [...ruledPlacements, ...linked],
    escalated: [
      ...Array.filterMap(ruledPlacements, ({ messageId, provisional }) =>
        Option.liftPredicate(messageId, () => provisional),
      ),
      ...Array.filterMap(judged, ({ link, decision }) =>
        Option.liftPredicate(link.messageId, () => decision !== "accept"),
      ),
    ],
    link: output,
    scored,
  };
};
