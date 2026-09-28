import type { MemoryScope } from "@reintersect/agent-memory";
import type { CircleAgentContext } from "#circleAgent/contextTypes";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Effect, Option, Ref } from "effect";
import { Audience } from "#ai/tools/audience";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { circleAgentInstructions, circleAgentMessage } from "#circleAgent/prompt";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulators";

const EVAL_POST_ID = "post-eval";

const EVAL_CONVERSATION_TITLE = "Eval conversation";

const EVAL_SOURCE_REPLY_ID = "reply-eval-source";

const THREAD_STARTED_AT = Date.parse("2026-09-21T09:00:00.000Z");

const REPLY_SPACING_MS = 4 * 60 * 1000;

export const circleAgentEvalPrompt = Effect.fn("evals.circleAgent.prompt")(function* (
  input: CircleAgentEvalInput,
) {
  const toolConversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make<ReadonlyArray<MemoryScope>>([]),
      privateConversation: false,
      participantMemberIds: [],
      assistantMessageId: yield* Ref.make("reply-eval-agent"),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues: [],
      codingEnabled: false,
      repositories: [],
    },
  };
  const sourceReplyId =
    input.mode === "implicit" || input.thread !== null
      ? Option.some(EVAL_SOURCE_REPLY_ID)
      : Option.none<string>();

  const context = {
    member: { memberId: "member-eval", userId: "user-eval", orgId: "org-eval", name: input.member },
    conversation: {
      postId: EVAL_POST_ID,
      title: EVAL_CONVERSATION_TITLE,
      circle: { id: EVAL_CIRCLE_ID, name: input.circle, slug: "circle-eval" },
    },
    source: { replyId: sourceReplyId, text: input.message },
    brief: input.brief,
    thread: Option.map(Option.fromNullable(input.thread), ({ omittedCount, replies }) => ({
      omittedCount,
      replies: Array.map(replies, (reply, index) => ({
        authorName: reply.author,
        authorKind: reply.kind,
        text: reply.text,
        truncated: false,
        createdAt: new Date(THREAD_STARTED_AT + index * REPLY_SPACING_MS),
        isSource: reply.isSource,
      })),
    })),
    memories: Array.map(input.memories, ({ text, date }) => ({
      text,
      date: new Date(`${date}T00:00:00.000Z`),
    })),
    audience: Audience.Circle({
      circleId: EVAL_CIRCLE_ID,
      allowedCircleIds: [EVAL_CIRCLE_ID],
      sourcePostId: EVAL_POST_ID,
      sourceReplyId,
    }),
    toolConversation,
    capabilities: input.capabilities,
  } satisfies CircleAgentContext;

  return {
    instructions: circleAgentInstructions({
      mode: input.mode,
      memberName: input.member,
      circleName: input.circle,
      capabilities: input.capabilities,
      connectionsAvailable: input.connectionsAvailable,
    }),
    message: circleAgentMessage(context),
  };
});
