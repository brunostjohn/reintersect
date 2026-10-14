import type {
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
import { Array, Option, pipe, Schema } from "effect";
import { conversationTitle, memberAuthor } from "./rowLabels";

const decisionRecord = (decision: ProactiveDecisionSource, context: RowContext): LinkedRecord => ({
  id: decision.id,
  kind: "decision",
  title: decision.titleText,
  href: `${conversationPath({
    postId: decision.postId,
    teamSlug: decision.post?.team?.slug ?? context.teamSlug,
  })}${formatDecisionPermalinkHash(decision.id)}`,
});

const relatedConversation = (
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
  related: pipe(
    Option.fromNullable(proactive.relatedConversation),
    Option.map((related) => relatedConversation(related, context)),
    Option.getOrNull,
  ),
  dismissed: proactive.dismissedAt !== null,
  feedback: proactive.feedback,
});

export const replyHint = (hint: HintSource | undefined) =>
  pipe(
    Option.fromNullable(hint),
    Option.filter(({ status }) => status === "answered"),
    Option.flatMap(({ id, answer, citations }) =>
      Option.all({
        id: Option.some(id),
        answer: Option.filter(Option.fromNullable(answer), (text) => text.trim().length > 0),
        citations: Schema.decodeUnknownOption(PostReplyHintCitationsSchema)(citations),
      }),
    ),
    Option.getOrNull,
  );

const runState = (run: RunSource): RunCardState => {
  if (run.hasError) return "failed";
  if (run.ongoingStreamId !== null || run.generationRequestedAt !== null) return "running";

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
