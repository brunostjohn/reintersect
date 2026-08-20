import type { Page, Route } from "@playwright/test";
import type { AgentScriptChat } from "@reintersect/database/agentFixtures";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { type ModelProvider, PrismaClient } from "@reintersect/database";
import {
  chunksToSSEBody,
  drainScriptChunks,
  scriptTranscriptForTurn,
} from "@reintersect/database/agentFixtures";
import { UI_MESSAGE_STREAM_HEADERS } from "ai";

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
    where: { userId_provider: { userId, provider } },
    create: {
      id: createId(),
      userId,
      provider,
      accountEmail: "fixture@reintersect.dev",
      refreshFailedAt: refreshFailedAt ?? null,
    },
    update: { refreshFailedAt: refreshFailedAt ?? null },
  });

export const setOngoingStreamId = async (conversationId: string, streamId: string | null) =>
  prisma.memberAgentConversation.update({
    where: { id: conversationId },
    data: { ongoingStreamId: streamId },
  });

interface DisconnectFixtureModelAuthOptions {
  userId: string;
}

export const disconnectFixtureModelAuth = async ({ userId }: DisconnectFixtureModelAuthOptions) =>
  prisma.thirdPartyModelAuth.deleteMany({ where: { userId } });

export const countConversationEvents = async (conversationId: string) =>
  prisma.memberAgentConversationEvent.count({ where: { conversationId } });

export const countConversationUserMessages = async (conversationId: string) =>
  prisma.memberAgentConversationUserMessage.count({ where: { conversationId } });

export const getConversationGenerationState = async (conversationId: string) =>
  prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      generationRequestedAt: true,
      modelId: true,
      modelProvider: true,
      ongoingStreamId: true,
      reasoningEffort: true,
    },
  });
