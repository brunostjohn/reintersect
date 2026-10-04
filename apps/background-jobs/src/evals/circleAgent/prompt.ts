import type { MemoryScope } from "@reintersect/agent-memory";
import type { CircleAgentContext } from "#circleAgent/contextTypes";
import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { Array, Effect, Option, Ref } from "effect";
import { Audience } from "#ai/tools/audience";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { CircleAgentHandoff } from "#circleAgent/contextTypes";
import { outcomeToolNames } from "#circleAgent/outcomeTools";
import { circleAgentInstructions, circleAgentMessage } from "#circleAgent/prompt";
import {
  askerIdOf,
  EVAL_NOW,
  EVAL_TIME_ZONE,
  emojiCapFor,
  emojiLegendFor,
  reactedByPeople,
  usableCustomEmoji,
} from "#evals/circleAgent/room";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulators";
import { canPin } from "#evals/circleAgent/toolNames";

const EVAL_POST_ID = "post-eval";

const EVAL_CONVERSATION_TITLE = "Eval conversation";

const EVAL_SOURCE_REPLY_ID = "reply-eval-source";

const EVAL_THREAD_ROOT_ID = "reply-eval-root";

const EVAL_AGENT_REPLY_ID = "reply-eval-agent";

const THREAD_STARTED_AT = Date.parse("2026-09-21T09:00:00.000Z");

const REPLY_SPACING_MS = 4 * 60 * 1000;

export const circleAgentEvalPrompt = Effect.fn("evals.circleAgent.prompt")(function* ({
  input,
  imageFiles,
}: CircleAgentEvalFixture) {
  const toolConversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make<ReadonlyArray<MemoryScope>>([]),
      privateConversation: false,
      participantMemberIds: [],
      assistantMessageId: yield* Ref.make(EVAL_AGENT_REPLY_ID),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues: [],
      codingEnabled: false,
      connectedCircle: false,
      repositories: [],
    },
  };
  const sourceReplyId =
    input.mode === "implicit" || input.thread !== null
      ? Option.some(EVAL_SOURCE_REPLY_ID)
      : Option.none<string>();
  const capabilities = { ...input.capabilities, pin: canPin(input.role) };

  const context = {
    member: {
      memberId: askerIdOf(input),
      userId: "user-eval",
      orgId: "org-eval",
      name: input.member,
      timeZone: input.timeZone ?? EVAL_TIME_ZONE,
    },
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
        reactions: Array.map(reply.reactions, ({ emoji, names }) => ({
          emoji,
          count: names.length,
          names,
          fromPeople: reactedByPeople(names),
        })),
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
    capabilities,
    emoji: {
      cap: emojiCapFor(input),
      usable: usableCustomEmoji(input),
      legend: emojiLegendFor(input),
    },
    roster: {
      members: Array.map(input.roster, ({ id, name }) => ({ memberId: id, name })),
      overflow: 0,
    },
    handoff: CircleAgentHandoff.None(),
    threadBrief: input.brief,
    requestImages: Array.map(imageFiles, ({ assetId, bytes, mediaType }) => ({
      assetId,
      image: bytes,
      mediaType,
    })),
    checkBack: Option.none(),
    agentReply: {
      replyId: EVAL_AGENT_REPLY_ID,
      threadRootId: input.thread === null ? Option.getOrNull(sourceReplyId) : EVAL_THREAD_ROOT_ID,
    },
    asOf: new Date(input.now ?? EVAL_NOW),
  } satisfies CircleAgentContext;

  return {
    instructions: circleAgentInstructions({
      mode: input.mode,
      memberName: input.member,
      circleName: input.circle,
      capabilities,
      connectionsAvailable: input.connectionsAvailable,
      emojiCap: context.emoji.cap,
      outcomeToolNames: outcomeToolNames({
        mode: input.mode,
        decisions: capabilities.decisions,
        handoff: "none",
      }),
    }),
    message: circleAgentMessage(context),
    context,
  };
});
