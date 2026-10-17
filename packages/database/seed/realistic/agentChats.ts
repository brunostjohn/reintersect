import type { Prisma } from "@reintersect/database/generatedClient";
import { createPrng } from "@reintersect/chat-structuring/script";
import { ASSISTANT_VARIANTS, labelPrompt } from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { transcriptMessageData } from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option } from "effect";
import { AGENT_PROMPT_GAP_SECONDS, AGENT_TURN_SECONDS, quantileAt } from "./calibration";

export interface AgentConversationSpec {
  readonly id: string;
  readonly memberId: string;
  readonly organizationId: string;
  readonly title: string;
  readonly purpose: "chat" | "execute";
  readonly conversationType: "reintersect" | "claudeCode" | "codex";
  readonly anthropic: boolean;
  readonly reasoningEffort: "low" | "medium" | "high" | "xhigh";
  readonly createdAt: number;
  readonly turns: number;
  readonly archived: boolean;
  readonly hasError: boolean;
  readonly initiatedFromPostId: string | null;
  readonly shareTeamId: string | null;
  readonly seed: number;
}

const REPLY_GROUPS = new Set([
  "reasoning",
  "searchTools",
  "workbench",
  "multiExecute",
  "markdown",
  "segments",
]);

const REPLIES = Array.filter(ASSISTANT_VARIANTS, ({ group }) => REPLY_GROUPS.has(group));

const FOLLOW_UPS = [
  "Can you check that against the logs from this morning?",
  "Good. Now write the change and open a PR.",
  "What would break if we shipped this today?",
  "Summarise that in three bullets for the circle.",
  "Try the other approach and compare.",
  "Run the tests again and tell me what fails.",
] as const;

const at = (ms: number) => new Date(Math.round(ms));

interface EventRowOptions {
  readonly conversationId: string;
  readonly atMs: number;
  readonly user?: string;
  readonly assistant?: string;
}

const eventRow = ({ conversationId, atMs, user, assistant }: EventRowOptions) => {
  const id = deterministicUlid(Math.round(atMs), user ?? assistant ?? conversationId);

  return {
    id,
    conversationId,
    sortPath: id,
    userMessageId: user ?? null,
    assistantMessageId: assistant ?? null,
  } satisfies Prisma.MemberAgentConversationEventCreateManyInput;
};

export const agentConversationRows = (spec: AgentConversationSpec) => {
  const prng = createPrng(spec.seed);
  const model = spec.anthropic
    ? { modelProvider: "AnthropicClaudeCode" as const, modelId: "claude-opus-4-5" }
    : { modelProvider: "OpenAICodex" as const, modelId: "gpt-5.5-codex" };
  const [, turns] = Array.mapAccum(
    Array.range(1, Math.max(1, spec.turns)),
    spec.createdAt,
    (promptAt, turn) => {
      const userId = `${spec.id}u${turn}`;
      const assistantId = `${spec.id}a${turn}`;
      const answeredAt = promptAt + quantileAt(AGENT_TURN_SECONDS, prng.float()) * 1000;
      const variant = Option.getOrThrow(Array.get(REPLIES, prng.int(0, REPLIES.length - 1)));
      const message = { id: assistantId, role: "assistant" as const, parts: variant.message.parts };
      const userEvent = eventRow({ conversationId: spec.id, atMs: promptAt, user: userId });
      const assistantEvent = eventRow({
        conversationId: spec.id,
        atMs: answeredAt,
        assistant: assistantId,
      });
      const rows = transcriptRows({
        conversationId: spec.id,
        parentEvent: assistantEvent,
        message,
        settled: true,
      });
      const nextAt = answeredAt + quantileAt(AGENT_PROMPT_GAP_SECONDS, prng.float()) * 1000;

      return [
        nextAt,
        {
          user: {
            id: userId,
            conversationId: spec.id,
            authorId: spec.memberId,
            content: labelPrompt(turn === 1 ? spec.title : prng.pick(FOLLOW_UPS)),
            createdAt: at(promptAt),
            updatedAt: at(promptAt),
          } satisfies Prisma.MemberAgentConversationUserMessageCreateManyInput,
          assistant: {
            id: assistantId,
            conversationId: spec.id,
            triggeredById: spec.memberId,
            ...transcriptMessageData({ message, rows, seededAt: at(answeredAt) }),
            modelProvider: model.modelProvider,
            modelId: model.modelId,
            reasoningEffort: spec.reasoningEffort,
            createdAt: at(answeredAt),
            updatedAt: at(answeredAt),
          } satisfies Prisma.MemberAgentConversationAssistantMessageCreateManyInput,
          events: [userEvent, assistantEvent],
          rows,
          answeredAt,
        },
      ] as const;
    },
  );
  const lastAt = Option.getOrElse(
    Option.map(Array.last(turns), ({ answeredAt }) => answeredAt),
    () => spec.createdAt,
  );

  return {
    conversation: {
      id: spec.id,
      memberId: spec.memberId,
      organizationId: spec.organizationId,
      purpose: spec.purpose,
      conversationType: spec.conversationType,
      title: spec.title,
      modelProvider: model.modelProvider,
      modelId: model.modelId,
      reasoningEffort: spec.reasoningEffort,
      lastRespondedAt: at(lastAt),
      lastRespondedById: spec.memberId,
      lastMessageAt: at(lastAt),
      createdAt: at(spec.createdAt),
      updatedAt: at(lastAt),
      archivedAt: spec.archived ? at(lastAt) : null,
      initiatedFromPostId: spec.initiatedFromPostId,
    } satisfies Prisma.MemberAgentConversationCreateManyInput,
    state: {
      id: spec.id,
      eventCount: turns.length * 2,
      messageCount: turns.length * 2,
      hasError: spec.hasError,
      updatedAt: at(lastAt),
    } satisfies Prisma.MemberAgentConversationStateCreateManyInput,
    users: Array.map(turns, ({ user }) => user),
    assistants: Array.map(turns, ({ assistant }) => assistant),
    events: Array.flatMap(turns, ({ events }) => events),
    transcripts: Array.map(turns, ({ rows }) => rows),
    participant: {
      id: `${spec.id}p`,
      memberId: spec.memberId,
      conversationId: spec.id,
      lastParticipatedAt: at(lastAt),
    } satisfies Prisma.MemberAgentConversationParticipantCreateManyInput,
    read: {
      id: `${spec.id}r`,
      memberId: spec.memberId,
      conversationId: spec.id,
      lastReadAt: at(lastAt + 60_000),
    } satisfies Prisma.MemberAgentConversationReadCreateManyInput,
    share: Option.map(
      Option.fromNullable(spec.shareTeamId),
      (teamId) =>
        ({
          id: `${spec.id}s`,
          teamId,
          conversationId: spec.id,
          permission: "readWrite",
          grantedById: spec.memberId,
          createdAt: at(lastAt),
          updatedAt: at(lastAt),
        }) satisfies Prisma.SharedCircleToMemberAgentConversationCreateManyInput,
    ),
    lastAt,
  };
};
