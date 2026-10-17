// i18n-ignore-file: storybook fixtures for an agent chat inside Activity
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { ModelProvider } from "@reintersect/database/browser";
import type { ConversationCore } from "$lib/components/agents/conversation/conversationCore.svelte";
import type { ConversationListCore } from "$lib/components/agents/conversation/types";
import type { AgentEventRow } from "$lib/components/agents/model";
import type { LabAgentKind } from "$lib/components/notificationsLab/types";
import type { AgentTranscript } from "./types";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { subagentStoryRows } from "$lib/components/agents/panel/activity/subagentStoryRows";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
import { turnStateFixture } from "$lib/story/turnStateFixtures";

export const LAB_AGENT_CONVERSATION_ID = "lab-agent-chat";

const STARTED_AT = Date.parse("2026-10-07T09:20:00Z");

const PROMPT_ROW_ID = "01KSUBAGENTSTORA0000000000";

const MODELS: Record<LabAgentKind, { id: string; provider: ModelProvider }> = {
  claudeCode: { id: "claude-opus-5-5", provider: "AnthropicClaudeCode" },
  codex: { id: "gpt-5.6-sol", provider: "OpenAICodex" },
  reintersect: { id: "claude-opus-5-5", provider: "AnthropicClaudeCode" },
};

export const LAB_AGENT_MODELS = [
  {
    provider: "AnthropicClaudeCode" as const,
    id: "claude-opus-5-5",
    displayName: "Claude Opus 5.5",
    reasoningEfforts: ["low", "medium", "high"] as const,
  },
  {
    provider: "OpenAICodex" as const,
    id: "gpt-5.6-sol",
    displayName: "GPT-5.6-Sol",
    reasoningEfforts: ["low", "medium", "high"] as const,
  },
];

export const LAB_MODEL_PROVIDERS = [
  {
    provider: "AnthropicClaudeCode",
    accountEmail: "kai@reintersect.com",
    createdAt: STARTED_AT,
    refreshFailedAt: null,
  },
  {
    provider: "OpenAICodex",
    accountEmail: "kai@reintersect.com",
    createdAt: STARTED_AT,
    refreshFailedAt: null,
  },
];

interface LabAgentChatOptions {
  readonly transcript: AgentTranscript;
  readonly title: string;
  readonly viewerId: string;
}

const noop = () => undefined;

export const labAgentChat = ({ transcript, title, viewerId }: LabAgentChatOptions) => {
  const rows = subagentStoryRows({
    parts: transcript.parts,
    settled: true,
    startedAt: STARTED_AT,
  });
  const [firstName = transcript.author.name, lastName = ""] = transcript.author.name.split(" ");
  const author = { id: transcript.author.id, user: { firstName, lastName, image: null } };
  const prompt: AgentEventRow = {
    id: PROMPT_ROW_ID,
    sortPath: PROMPT_ROW_ID,
    parentId: null,
    userMessage: {
      id: `${PROMPT_ROW_ID}-message`,
      content: plainTextDoc(transcript.prompt),
      createdAt: STARTED_AT - 20_000,
      authorId: transcript.author.id,
      author,
    },
  };
  const events = [prompt, ...rows.events];
  const conversation = {
    id: LAB_AGENT_CONVERSATION_ID,
    conversationType: transcript.agent,
    title,
    memberId: transcript.author.id,
    member: author,
    copiedFromId: null,
    initiatedFromPostId: null,
    sharedWithMembers: [],
    sharedWithCircles: [],
    readStates: null,
    mutes: null,
    lastRespondedAt: STARTED_AT,
    lastRespondedById: null,
    ...turnStateFixture({ id: LAB_AGENT_CONVERSATION_ID }),
  };
  const message = rows.events.find(
    ({ assistantMessage }) => assistantMessage != null,
  )?.assistantMessage;
  const turn = {
    messageId: message?.id ?? "assistant-story",
    message,
    summary: message?.transcriptSummary as TranscriptSummary | undefined,
    isLatest: true,
    turnActive: false,
    chainsActive: false,
    settled: true,
    continuesBelow: false,
    timing: undefined,
    startedAt: STARTED_AT,
    revealPending: false,
    streaming: false,
    citations: new Map(),
    inlineAttachmentIds: new Set(),
    attachments: [],
    liveItems: () => [],
    openChainPatch: noop,
    line: () => DEFAULT_WORKING_LINE,
  };
  const model = MODELS[transcript.agent];
  const core = {
    conversationId: LAB_AGENT_CONVERSATION_ID,
    conversationType: transcript.agent,
    conversationReady: true,
    conversationConfirmed: true,
    agentLocked: true,
    convo: { current: conversation },
    capabilities: AGENT_CAPABILITIES[transcript.agent],
    modelId: model.id,
    modelVendor: model.provider,
    turns: {
      listTailRows: [],
      tailRows: [],
      isAwaitingUser: false,
      lastAssistantMessageId: message?.id,
      view: () => turn,
    },
    turnPhase: "settled",
    turnSettled: true,
    latestTurnCompacted: false,
    reactionsEnabled: false,
    canWrite: true,
    runTriggeredByMe: true,
    isGuestConversation: false,
    isCompacting: false,
    hasMultipleParticipants: transcript.author.id !== viewerId,
    hasError: false,
    queuePausedAt: null,
    todos: [],
    selfAuthor: undefined,
    feedbackApi: undefined,
    generation: { isGenerating: false, isStopping: false, stop: noop },
    draftSharing: { circle: undefined, keepsPrivate: false, toggle: noop },
    session: {
      chat: { id: LAB_AGENT_CONVERSATION_ID, messages: [], status: "ready" },
      setModelOverrides: noop,
      setAgentOverride: noop,
    },
    queue: {
      items: [],
      unavailable: false,
      isPendingFor: () => false,
      remove: noop,
      sendNow: noop,
      reorder: noop,
      resume: noop,
    },
    composerSend: {
      canSend: true,
      canSteer: false,
      canCompact: false,
      send: () => Promise.resolve("sent"),
      steer: () => Promise.resolve("sent"),
      compact: () => Promise.resolve(),
      pendingMessage: noop,
      retry: noop,
    },
    registerComposerFiller: () => noop,
    turnRewrite: {
      canRewrite: false,
      retryReply: noop,
      resendEditedMessage: noop,
      regenerate: noop,
    },
  } as unknown as ConversationListCore & ConversationCore;

  return { events, conversation, core };
};
