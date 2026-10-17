import type { AgentScriptChat } from "@reintersect/database/agentFixtures";
import { createId } from "@paralleldrive/cuid2";
import { expect, type Page, type Route } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { type ModelProvider, PrismaClient } from "@reintersect/database";
import {
  chunksToSSEBody,
  drainScriptChunks,
  scriptTranscriptForTurn,
} from "@reintersect/database/agentFixtures";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  ensureConversationStateSql,
} from "@reintersect/database/turnState";
import { isStaticToolUIPart, UI_MESSAGE_STREAM_HEADERS } from "ai";
import { Array, Either, identity, Option, pipe } from "effect";

const SSE_HEADERS = { ...UI_MESSAGE_STREAM_HEADERS };

const EXHAUSTED_FALLBACK =
  "The script has no more scripted replies, so this fallback response streamed instead.";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const postedAssistantMessageId = (route: Route) => {
  const posted = route.request().postDataJSON() as { assistantMessageId?: string } | null;

  return posted?.assistantMessageId;
};

interface RouteChatScriptOptions {
  truncateAfterChunks?: number;
}

export const routeChatScript = (
  page: Page,
  script: AgentScriptChat,
  { truncateAfterChunks }: RouteChatScriptOptions = {},
) => {
  const progress = { turn: 0 };

  return page.route("**/chat", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();

    const transcript = scriptTranscriptForTurn(script, progress.turn);

    progress.turn += 1;

    const chunks = await drainScriptChunks(script, {
      transcript,
      assistantMessageId: postedAssistantMessageId(route),
      fallback: EXHAUSTED_FALLBACK,
    });
    const body = chunksToSSEBody(
      truncateAfterChunks === undefined ? chunks : chunks.slice(0, truncateAfterChunks),
    );

    await route.fulfill({ status: 200, headers: SSE_HEADERS, body });
  });
};

interface RouteChatFailureOptions {
  status?: number;
  hang?: boolean;
}

export const routeChatFailure = (
  page: Page,
  { status = 500, hang }: RouteChatFailureOptions = {},
) =>
  page.route("**/chat", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    if (hang === true) return;

    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ message: "Simulated agent failure" }),
    });
  });

export const routeChatStream = (page: Page, responses: readonly (number | AgentScriptChat)[]) => {
  const progress = { index: 0 };

  return page.route("**/chat/stream/*", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();

    const response = responses[Math.min(progress.index, responses.length - 1)];

    progress.index += 1;

    if (typeof response === "number") {
      await route.fulfill({ status: response, body: "" });
      return;
    }

    const chunks = await drainScriptChunks(response, { fallback: EXHAUSTED_FALLBACK });

    await route.fulfill({ status: 200, headers: SSE_HEADERS, body: chunksToSSEBody(chunks) });
  });
};

export const stubAvailableModels = (page: Page, value: unknown) =>
  page.route("**/rpc/model", async (route) => {
    const firstLine = (route.request().postData() ?? "").split("\n").find(Boolean) ?? "{}";
    const { id } = JSON.parse(firstLine) as { id?: string };

    await route.fulfill({
      contentType: "application/ndjson",
      body: `${JSON.stringify({
        _tag: "Exit",
        requestId: id,
        exit: { _tag: "Success", value },
      })}\n`,
    });
  });

const FIXTURE_ACCOUNT_EMAIL = "fixture@reintersect.dev";

interface ConnectFixtureModelAuthOptions {
  userId: string;
  provider?: ModelProvider;
  refreshFailedAt?: Date;
}

export const connectFixtureModelAuth = async ({
  userId,
  provider = "AnthropicClaudeCode",
  refreshFailedAt,
}: ConnectFixtureModelAuthOptions) =>
  prisma.thirdPartyModelAuth.upsert({
    where: {
      userId_provider_providerAccountId: {
        userId,
        provider,
        providerAccountId: FIXTURE_ACCOUNT_EMAIL,
      },
    },
    create: {
      id: createId(),
      userId,
      provider,
      providerAccountId: FIXTURE_ACCOUNT_EMAIL,
      accountEmail: FIXTURE_ACCOUNT_EMAIL,
      refreshFailedAt: refreshFailedAt ?? null,
    },
    update: { refreshFailedAt: refreshFailedAt ?? null },
  });

interface CreateUnfinishedAgentConversationOptions {
  memberId: string;
  organizationId: string;
  title?: string;
  hasError?: boolean;
}

export const createUnfinishedAgentConversation = async ({
  memberId,
  organizationId,
  title = "Unfinished e2e conversation",
  hasError = true,
}: CreateUnfinishedAgentConversationOptions) => {
  const now = new Date();
  const conversation = await prisma.memberAgentConversation.create({
    data: {
      id: createId(),
      memberId,
      organizationId,
      title,
      lastMessageAt: now,
      participants: { create: { memberId, lastParticipatedAt: now } },
      state: { create: { hasError } },
    },
    select: { id: true },
  });

  return {
    id: conversation.id,
    cleanup: async () => {
      await prisma.memberAgentConversation.deleteMany({ where: { id: conversation.id } });
    },
  };
};

export const setOngoingStreamId = async (conversationId: string, streamId: string | null) => {
  await prisma.$queryRaw(ensureConversationStateSql([conversationId]));

  return prisma.memberAgentConversationState.update({
    where: { id: conversationId },
    data: { ongoingStreamId: streamId },
  });
};

interface DisconnectFixtureModelAuthOptions {
  userId: string;
  provider?: ModelProvider;
}

export const disconnectFixtureModelAuth = async ({
  userId,
  provider,
}: DisconnectFixtureModelAuthOptions) =>
  prisma.thirdPartyModelAuth.deleteMany({ where: { userId, provider } });

export const countConversationEvents = async (conversationId: string) =>
  prisma.memberAgentConversationEvent.count({ where: { conversationId, parentId: null } });

export const countConversationUserMessages = async (conversationId: string) =>
  prisma.memberAgentConversationUserMessage.count({ where: { conversationId } });

export const getConversationGenerationState = async (conversationId: string) => {
  const conversation = await prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      ...conversationTurnStateSelect,
      modelId: true,
      modelProvider: true,
      reasoningEffort: true,
    },
  });
  const { generationRequestedAt, ongoingStreamId } = conversationTurnState(conversation);
  const { modelId, modelProvider, reasoningEffort } = conversation;

  return { generationRequestedAt, modelId, modelProvider, ongoingStreamId, reasoningEffort };
};

export const getConversationAgent = (conversationId: string) =>
  prisma.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: { conversationType: true, modelId: true, modelProvider: true },
  });

export const setConversationTitle = (conversationId: string, title: string) =>
  prisma.memberAgentConversation.update({ where: { id: conversationId }, data: { title } });

export const setConversationModel = (
  conversationId: string,
  model: { modelProvider: "AnthropicClaudeCode" | "OpenAICodex"; modelId: string },
) => prisma.memberAgentConversation.update({ where: { id: conversationId }, data: model });

export const waitForGenerationSettled = (conversationId: string) =>
  expect
    .poll(
      async () => {
        const conversation = await prisma.memberAgentConversation.findUnique({
          where: { id: conversationId },
          select: { ...conversationTurnStateSelect, lastRespondedAt: true },
        });

        return (
          conversation !== null &&
          conversationTurnState(conversation).ongoingStreamId === null &&
          conversation.lastRespondedAt !== null
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);

export const getMemberShareGrants = async (conversationId: string) => {
  const grants = await prisma.sharedMemberToMemberAgentConversation.findMany({
    where: { conversationId },
    select: { memberId: true },
  });

  return grants.map(({ memberId }) => memberId);
};

export const getExecuteSystemEventData = async (conversationId: string) => {
  const event = await prisma.memberAgentConversationSystemEvent.findFirstOrThrow({
    where: { conversationId, kind: "execute" },
    select: { data: true },
  });

  return event.data;
};

export const getConversationDeletedAt = async (conversationId: string) => {
  const conversation = await prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { deletedAt: true },
  });

  return conversation.deletedAt;
};

export const getCircleShareGrants = async (conversationId: string) => {
  const grants = await prisma.sharedCircleToMemberAgentConversation.findMany({
    where: { conversationId },
    select: { teamId: true },
  });

  return grants.map(({ teamId }) => teamId);
};

export const countConversationShares = async (conversationId: string) => {
  const [members, circles] = await Promise.all([
    prisma.sharedMemberToMemberAgentConversation.count({ where: { conversationId } }),
    prisma.sharedCircleToMemberAgentConversation.count({ where: { conversationId } }),
  ]);

  return members + circles;
};

export const getParticipantMemberIds = async (conversationId: string) => {
  const participants = await prisma.memberAgentConversationParticipant.findMany({
    where: { conversationId },
    select: { memberId: true },
  });

  return participants.map(({ memberId }) => memberId);
};

export const getConversationParticipation = (conversationId: string, memberId: string) =>
  prisma.memberAgentConversationParticipant.findUnique({
    where: { memberId_conversationId: { memberId, conversationId } },
    select: { lastParticipatedAt: true, sharedAt: true, sharedReplyAt: true },
  });

export const getConversationReactions = async (conversationId: string) =>
  prisma.memberAgentConversationMessageReaction.findMany({
    where: {
      OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
    },
    select: { memberId: true, emoji: true, userMessageId: true, assistantMessageId: true },
  });

export const getMuteRow = async (memberId: string, conversationId: string) =>
  prisma.memberAgentConversationMute.findUnique({
    where: { memberId_conversationId: { memberId, conversationId } },
  });

export const getReadState = async (memberId: string, conversationId: string) =>
  prisma.memberAgentConversationRead.findUnique({
    where: { memberId_conversationId: { memberId, conversationId } },
    select: { lastReadAt: true, markedUnreadAt: true },
  });

export const getAgentNotifications = async (memberId: string, notificationType: string) =>
  prisma.notification.findMany({
    where: { memberId, notificationType },
    select: { subject: true, body: true, data: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

export const getConversationCopyMeta = async (conversationId: string) =>
  prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { copiedFromId: true, hasMultipleParticipants: true, title: true },
  });

export const getLatestClientToolPart = async (conversationId: string) => {
  const row = await prisma.memberAgentConversationAssistantMessage.findFirst({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    include: assistantTranscriptInclude,
  });

  return pipe(
    Option.fromNullable(row),
    Option.map((stored) => Either.getOrThrowWith(assembleAssistantMessageRow(stored), identity)),
    Option.flatMap(({ parts }) => Array.findFirst(parts, isStaticToolUIPart)),
    Option.getOrUndefined,
  );
};
