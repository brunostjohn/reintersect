import type {
  HintMessageSource,
  HintSource,
  MessageSource,
  ProactiveDecisionSource,
  ProactiveRelatedSource,
  ProactiveSource,
  RowContext,
  RunSource,
} from "./rowSources";
import type {
  LinkedRecord,
  ProactiveMessage,
  RelatedConversation,
  RunCard,
  RunCardState,
} from "./types";
import {
  agentConversationPath,
  conversationPath,
  formatDecisionPermalinkHash,
  PostReplyHintCitationsSchema,
} from "@reintersect/effect/schema";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { Array, Option, pipe, Schema } from "effect";
import { citedMessage, conversationTitle, memberAuthor } from "./rowLabels";

const decisionRecord = (decision: ProactiveDecisionSource, context: RowContext): LinkedRecord => ({
  id: decision.id,
  kind: "decision",
  title: decision.titleText,
  href: `${conversationPath({
    postId: decision.postId,
    teamSlug: decision.post?.team?.slug ?? context.teamSlug,
  })}${formatDecisionPermalinkHash(decision.id)}`,
});

export const relatedConversation = (
  related: ProactiveRelatedSource,
  context: RowContext,
): RelatedConversation => ({
  postId: related.id,
  title: conversationTitle(related.titleText),
  circleName: related.team?.name ?? null,
  circleEmoji: related.team?.emoji ?? null,
  href: conversationPath({ postId: related.id, teamSlug: related.team?.slug ?? context.teamSlug }),
});

export const proactiveMessage = (
  proactive: ProactiveSource,
  context: RowContext,
): ProactiveMessage => ({
  id: proactive.id,
  case: proactive.kind,
  citationMessageIds: proactive.citations,
  decision: pipe(
    Option.fromNullable(proactive.decision),
    Option.map((decision) => decisionRecord(decision, context)),
    Option.getOrNull,
  ),
  related: null,
  dismissed: proactive.dismissedAt !== null,
  feedback: proactive.feedback,
});

const hintMessages = (sources: ReadonlyArray<HintMessageSource>, viewerId: string) =>
  new Map(
    Array.map(
      sources,
      ({ memoryId, message }) =>
        [
          memoryId,
          pipe(
            Option.fromNullable(message),
            Option.map((source) => citedMessage(source, viewerId)),
            Option.getOrNull,
          ),
        ] as const,
    ),
  );

export const replyHint = (hint: HintSource | undefined, viewerId: string) =>
  pipe(
    Option.fromNullable(hint),
    Option.filter(({ status }) => status === "answered"),
    Option.flatMap(({ id, answer, citations, sources = [] }) =>
      Option.all({
        id: Option.some(id),
        answer: Option.filter(Option.fromNullable(answer), (text) => text.trim().length > 0),
        citations: Schema.decodeUnknownOption(PostReplyHintCitationsSchema)(citations),
        messages: Option.some(hintMessages(sources, viewerId)),
      }),
    ),
    Option.getOrNull,
  );

const runState = (run: RunSource): RunCardState => {
  const { hasError, ongoingStreamId, generationRequestedAt } = conversationTurnState(run);

  if (hasError) return "failed";
  if (ongoingStreamId !== null || generationRequestedAt !== null) return "running";

  return "succeeded";
};

interface RunCardOptions extends RowContext {
  readonly conversationId: string | null;
}

const runCard = (run: RunSource, { conversationId, viewerId }: RunCardOptions): RunCard => {
  const state = runState(run);

  return {
    runId: run.id,
    conversationId,
    title: run.title ?? "",
    state,
    startedBy: memberAuthor(run.member, { memberId: run.memberId, viewerId }),
    startedAt: run.createdAt,
    finishedAt: state === "running" ? null : run.lastRespondedAt,
    latestStep: null,
    pullRequest: null,
    href: agentConversationPath({ conversationId: run.id }),
  };
};

const EXECUTE_PURPOSE = "execute";

export const messageRun = (
  message: Pick<MessageSource, "continuedInConversations" | "postId">,
  context: RowContext,
) =>
  pipe(
    Array.findFirst(
      message.continuedInConversations ?? [],
      (run) => run.purpose === EXECUTE_PURPOSE,
    ),
    Option.map((run) => runCard(run, { ...context, conversationId: message.postId })),
    Option.getOrNull,
  );
