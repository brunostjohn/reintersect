import type { Prisma } from "@reintersect/database/generatedClient";
import type { InstancePlan } from "./instancePlan";
import { Array, Option } from "effect";
import { scriptRuns } from "./agentSpecs";
import { callRows, scriptCalls } from "./calls";
import {
  cardRow,
  conversationMemberRows,
  feedEventRows,
  messageRows,
  postCountsRow,
  postRow,
  reactionRows,
  statusChangeRows,
} from "./chatRows";
import { decisionRows } from "./decisions";

export const planRows = (plan: InstancePlan) => {
  const messages = messageRows(plan);
  const decided = Array.map(plan.conversations, (conversation) => decisionRows(plan, conversation));
  const calls = Array.getSomes(Array.map(scriptCalls(plan), (call) => callRows(plan, call)));
  const runs = scriptRuns(plan);

  return {
    comments: Array.map(messages, ({ comment }) => comment),
    entries: [
      ...Array.map(messages, ({ entry }) => entry),
      ...Array.map(calls, ({ entry }) => entry),
    ],
    replyEvents: Array.getSomes(
      Array.map(messages, ({ filed }) => Option.map(filed, ({ event }) => event)),
    ),
    activities: [
      ...Array.getSomes(
        Array.map(messages, ({ filed }) => Option.map(filed, ({ activity }) => activity)),
      ),
      ...Array.getSomes(
        Array.flatMap(decided, ({ decided: rows }) => Array.map(rows, ({ activity }) => activity)),
      ),
    ],
    uploads: Array.flatMap(messages, ({ uploads }) => uploads),
    posts: Array.map(plan.conversations, (conversation) => postRow(plan, conversation)),
    postCounts: Array.map(plan.conversations, postCountsRow),
    cards: Array.map(plan.conversations, (conversation) => cardRow(plan, conversation)),
    conversationMembers: Array.flatMap(plan.conversations, (conversation) =>
      conversationMemberRows(plan, conversation),
    ),
    statusChanges: Array.flatMap(plan.conversations, (conversation) =>
      statusChangeRows(plan, conversation),
    ),
    reactions: reactionRows(plan),
    feedEvents: feedEventRows(plan),
    dismissals: Array.flatMap(plan.conversations, ({ postId, card }) =>
      Array.map(
        Array.dedupeWith(card.dismissals, (a, b) => a.memberId === b.memberId),
        ({ memberId, atMs }) =>
          ({
            id: plan.context.id(`dismissal:${postId}:${memberId}`),
            memberId,
            postId,
            nudge: "agreed",
            dismissedAt: new Date(atMs),
          }) satisfies Prisma.MemberConversationNudgeDismissalCreateManyInput,
      ),
    ),
    proactive: Array.filterMap(plan.proactive, (proactive) =>
      Option.map(
        Array.findFirst(plan.conversations, ({ key }) => key === proactive.key),
        (conversation) =>
          ({
            id: proactive.id,
            teamId: plan.context.teamId,
            messageId: proactive.messageId,
            kind: proactive.kind,
            postId: conversation.postId,
            decisionId:
              proactive.kind === "reopens"
                ? Option.getOrNull(
                    Option.map(
                      Array.last(conversation.card.decisions),
                      ({ decisionId }) => decisionId,
                    ),
                  )
                : null,
            createdAt: new Date(proactive.createdAt),
          }) satisfies Prisma.ProactiveMessageCreateManyInput,
      ),
    ),
    decisionRuns: Array.flatMap(decided, ({ decided: rows }) => Array.map(rows, ({ run }) => run)),
    decisions: Array.flatMap(decided, ({ decided: rows }) =>
      Array.map(rows, ({ decision }) => decision),
    ),
    decisionParticipants: Array.flatMap(decided, ({ decided: rows }) =>
      Array.flatMap(rows, ({ participants }) => participants),
    ),
    decisionLinks: Array.getSomes(Array.map(decided, ({ link }) => link)),
    otherEvents: [
      ...Array.flatMap(decided, ({ decided: rows }) => Array.map(rows, ({ event }) => event)),
      ...Array.flatMap(calls, ({ events }) => events),
      ...Array.map(runs, ({ event }) => event),
    ],
    calls: Array.map(calls, ({ call }) => call),
    callParticipants: Array.flatMap(calls, ({ participants }) => participants),
    runSpecs: Array.map(runs, ({ spec }) => spec),
  };
};

export type PlanRows = ReturnType<typeof planRows>;
