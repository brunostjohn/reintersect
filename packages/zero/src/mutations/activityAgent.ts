import type { ActivityReason } from "@reintersect/effect/schema";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { applyActivityActs } from "#mutations/activityActs";
import { loadActivityBySubject } from "#mutations/activityRow";

export interface AgentChatActOptions {
  readonly memberId: string;
  readonly conversationId: string;
}

const subjectOf = (conversationId: string) => ({ kind: "agentChat" as const, id: conversationId });

const readThroughOf = ({ memberId, conversationId }: AgentChatActOptions, at: number) => ({
  _tag: "readThrough" as const,
  memberId,
  subject: subjectOf(conversationId),
  position: null,
  at,
});

const resolveOpenRequestsFor = (reasons: ReadonlyArray<ActivityReason>) =>
  Effect.fn("activity.agent.resolveOpenRequests")(function* ({
    memberId,
    conversationId,
  }: AgentChatActOptions) {
    const at = yield* Clock.currentTimeMillis;
    const activity = yield* loadActivityBySubject(
      memberId,
      activitySubjectKey("agentChat", conversationId),
    );
    const identities = Option.match(activity, {
      onNone: () => [],
      onSome: ({ row }) =>
        Array.filterMap(row.openRequests, ({ identity, reason }) =>
          Array.contains(reasons, reason) ? Option.some(identity) : Option.none(),
        ),
    });

    yield* applyActivityActs([
      ...Array.map(identities, (requestIdentity) => ({
        _tag: "requestResolved" as const,
        memberId,
        subject: subjectOf(conversationId),
        requestIdentity,
        at,
      })),
      readThroughOf({ memberId, conversationId }, at),
    ]);
  });

export const retryAgentChatActivity = resolveOpenRequestsFor(["agentFailed"]);

export const reviewAgentChatActivity = resolveOpenRequestsFor(["agentChanges"]);

export const replyAgentChatActivity = Effect.fn("activity.agent.reply")(function* ({
  memberId,
  conversationId,
}: AgentChatActOptions) {
  const read = readThroughOf({ memberId, conversationId }, yield* Clock.currentTimeMillis);

  yield* applyActivityActs([{ ...read, _tag: "replied" }, read]);
});

export interface AgentToolCallActOptions extends AgentChatActOptions {
  readonly messageId: string;
  readonly toolCallId: string;
}

export const resolveAgentToolCallActivity = Effect.fn("activity.agent.resolveToolCall")(function* ({
  memberId,
  conversationId,
  messageId,
  toolCallId,
}: AgentToolCallActOptions) {
  const at = yield* Clock.currentTimeMillis;

  yield* applyActivityActs([
    {
      _tag: "requestResolved",
      memberId,
      subject: subjectOf(conversationId),
      requestIdentity: `toolCall:${messageId}:${toolCallId}`,
      at,
    },
    readThroughOf({ memberId, conversationId }, at),
  ]);
});
