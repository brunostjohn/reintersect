import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { agentCallsOf, callListLine, loadAgentCallRows, readableCallsWhere } from "#ai/calls/index";
import { readableCircleWhere } from "#ai/tools/audience";
import { ConversationNotFoundError } from "#ai/tools/conversationReplies";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";

const GET_CALLS_LIMIT = 25;

export const GetCalls = Tool.make("GetCalls", {
  parameters: {
    conversationId: Schema.propertySignature(EntityId).annotations({
      description:
        "The conversation whose calls to list: a conversation id from the message, SearchReintersect, GetConversations, or a call result.",
    }),
  },
  description:
    "List the calls held or scheduled in one conversation, newest first: each call's id, title, when it happened or is planned, who joined or was invited, and its summary headline. Use it when someone asks about a call, a meeting, or what was said out loud in a conversation. Open one with GetCall for its summary, what it agreed and its action items, or with ReadCallTranscript for what was said.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    text: Schema.String.annotations({
      description: "The calls as markdown, one line per call, newest first.",
    }),
  }),
  failure: Schema.Union(ConversationNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Get Calls")
  .annotate(InvocationStatus, { invoking: "Looking for calls", invoked: "Looked for calls" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const GetCallsLive = Effect.fn("ai.GetCallsLive")(function* ({
  conversationId,
}: Tool.Parameters<typeof GetCalls>): EffectToolFn<typeof GetCalls> {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  const team = yield* readableCircleWhere(user);
  const post = yield* withSafeToolFailure(
    db.teamMessageBoardPost.findFirst({
      where: { id: conversationId, team },
      select: { id: true },
    }),
  ).pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(post)) {
    const guidance = `Conversation ${conversationId} was not found or is not readable here. Use a conversation id from the message, SearchReintersect or GetConversations.`;

    return yield* new ConversationNotFoundError({ conversationId, guidance, message: guidance });
  }

  const access = yield* readableCallsWhere;
  const rows = yield* withSafeToolFailure(
    loadAgentCallRows({
      where: { ...access, postId: conversationId, status: { not: "cancelled" } },
      take: GET_CALLS_LIMIT,
    }),
  );
  const calls = yield* withSafeToolFailure(agentCallsOf(rows));

  return {
    text: Array.match(calls, {
      onEmpty: () => `No calls in conversation ${conversationId}.`,
      onNonEmpty: (listed) =>
        [
          `## Calls in conversation ${conversationId}, newest first`,
          ...Array.map(listed, callListLine),
          ...(listed.length === GET_CALLS_LIMIT
            ? [`Only the ${GET_CALLS_LIMIT} newest calls are listed.`]
            : []),
        ].join("\n"),
    }),
  };
});
