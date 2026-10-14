import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConversationPlan, InstancePlan } from "./instancePlan";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option, Order, pipe, Record } from "effect";
import { textDocument } from "./document";

const PARTICIPANT_LIMIT = 3;

export const topMembers = (conversation: ConversationPlan) =>
  pipe(
    Array.filterMap(conversation.messages, ({ memberId }) => memberId),
    Array.groupBy((memberId) => memberId),
    Record.toEntries,
    Array.sort(
      Order.reverse(
        Order.mapInput(
          Order.number,
          ([, messages]: readonly [string, ReadonlyArray<string>]) => messages.length,
        ),
      ),
    ),
    Array.map(([memberId]) => memberId),
  );

export interface PostDecisionLink {
  readonly postId: string;
  readonly currentDecisionId: string;
  readonly latestDecisionRunId: string;
}

export const decisionRows = (plan: InstancePlan, conversation: ConversationPlan) => {
  const members = topMembers(conversation);
  const fallback = Option.getOrNull(Array.head(members));
  const decided = Array.map(conversation.card.decisions, (decision, index) => {
    const runId = plan.context.id(`run:${decision.decisionId}`);
    const resolver = decision.actorMemberId ?? fallback;
    const at = new Date(decision.atMs);
    const title = decision.title === "" ? "Agreed in the conversation" : decision.title;
    const eventId = deterministicUlid(decision.atMs, `post-resolved:${decision.decisionId}`);

    return {
      run: {
        id: runId,
        postId: conversation.postId,
        requestedByMemberId: resolver,
        commentCountAtResolve: Array.filter(
          conversation.messages,
          ({ createdAt }) => createdAt <= decision.atMs,
        ).length,
        resultDecisionId: decision.decisionId,
        status: "published",
        completedAt: at,
        createdAt: at,
        updatedAt: at,
      } satisfies Prisma.TeamMessageBoardPostDecisionRunCreateManyInput,
      decision: {
        id: decision.decisionId,
        postId: conversation.postId,
        sourceRunId: runId,
        titleText: title,
        document: textDocument(title),
        summaryText: title,
        resolvedById: resolver,
        createdAt: at,
        updatedAt: at,
      } satisfies Prisma.TeamMessageBoardPostDecisionCreateManyInput,
      participants: Array.map(
        Array.take(members, PARTICIPANT_LIMIT),
        (memberId, rank) =>
          ({
            id: plan.context.id(`participant:${decision.decisionId}:${memberId}`),
            decisionId: decision.decisionId,
            memberId,
            role: rank === 0 ? "action_owner" : "contributor",
            rank,
          }) satisfies Prisma.TeamMessageBoardPostDecisionParticipantCreateManyInput,
      ),
      event: {
        id: eventId,
        kind: index === 0 ? "postResolved" : "postDecisionUpdated",
        rootPostId: conversation.postId,
        sortPath: eventId,
        decisionId: decision.decisionId,
        actorMemberId: resolver,
      } satisfies Prisma.TeamMessageBoardPostEventCreateManyInput,
      activity: Option.map(
        Option.fromNullable(resolver),
        (actorId) =>
          ({
            id: eventId,
            createdAt: at,
            teamId: plan.context.teamId,
            postId: conversation.postId,
            actorId,
          }) satisfies Prisma.TeamMessageBoardActivityCreateManyInput,
      ),
      runId,
    };
  });

  return {
    decided,
    link: Option.map(
      Array.last(decided),
      ({ decision, runId }): PostDecisionLink => ({
        postId: conversation.postId,
        currentDecisionId: decision.id,
        latestDecisionRunId: runId,
      }),
    ),
  };
};
