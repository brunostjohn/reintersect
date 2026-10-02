import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType } from "@reintersect/database/browser";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { ResumeTarget } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { Option, Schema } from "effect";
import { AgentDevtoolsSeamTransport } from "$lib/components/agents/devtools";
import { AgentChat, type LiveTurns, liveTurnsFor } from "$lib/components/agents/live";
import { API_URL } from "$lib/constants";
import { useAgentNoun } from "$lib/preferences/agentNoun.svelte";
import { dev } from "$lib/utils";
import { type ConversationRequestKind, ConversationTransport } from "./conversationTransport";

type ModelVendor = (typeof ModelProviderSchema)["Type"];

const OWN_STREAM_QUERY = "?wait=1";

const StreamCursorPart = Schema.Struct({
  type: Schema.Literal("data-streamCursor"),
  data: Schema.Struct({
    messageId: Schema.String,
    step: Schema.NonNegativeInt,
    partIndex: Schema.NonNegativeInt,
  }),
});

export interface ConversationSessionDeps {
  modelId: () => string | null | undefined;
  modelVendor: () => ModelVendor | null | undefined;
  modelReasoningEffort: () => ReasoningEffort | undefined;
  analyticsSessionId: () => string | undefined;
  resumeSeed: () => AgentUIMessage[] | undefined;
  resumeTarget: () => ResumeTarget | undefined;
  ongoingStreamId: () => string | null;
  trailingReplyLanded: () => boolean;
  continueReply: (assistantMessageId: string) => void;
}

interface ConversationSessionOptions {
  id: string | undefined;
  resetToken: number;
  seedMessages: AgentUIMessage[];
  deps: ConversationSessionDeps;
}

interface ReconnectRecord {
  streamId: string;
  attempts: number;
}

export class ConversationSession {
  readonly resetToken: number;
  readonly chat: AgentChat;
  readonly live: LiveTurns;
  routeId = $state<string | undefined>();
  createdConversationId = $state<string | undefined>();
  sendRejection = $state<AgentErrorData | undefined>();
  isAttachedToStream = $state(false);
  waitForOwnStream = $state(false);
  reconnects = $state<ReconnectRecord>({ streamId: "", attempts: 0 });
  lastRequest = $state<ConversationRequestKind | null>(null);
  modelIdOverride = $state<string | null>(null);
  modelVendorOverride = $state<ModelVendor | null>(null);
  modelReasoningEffortOverride = $state<ReasoningEffort | undefined>();
  hasModelReasoningEffortOverride = $state(false);
  agentOverride = $state<ConversationType | null>(null);
  readonly #deps: ConversationSessionDeps;
  readonly #transport: ConversationTransport;
  #resumeQuery = "";
  #disposed = false;

  constructor({ id, resetToken, seedMessages, deps }: ConversationSessionOptions) {
    const chatId = id ?? createId();

    this.#deps = deps;
    this.routeId = id;
    this.resetToken = resetToken;
    this.live = liveTurnsFor(chatId);

    this.#transport = new ConversationTransport({
      api: `${API_URL}/chat`,
      credentials: "include",
      prepareSendMessagesRequest: ({ id: requestId, messages, body }) => ({
        body: {
          id: requestId,
          message: messages[messages.length - 1],
          modelId: deps.modelId(),
          modelProvider: deps.modelVendor(),
          reasoningEffort: deps.modelReasoningEffort(),
          posthogSessionId: deps.analyticsSessionId(),
          ...body,
        },
      }),
      prepareReconnectToStreamRequest: ({ id: requestId }) => ({
        api: `${API_URL}/chat/stream/${requestId}${this.#resumeQuery}`,
        credentials: "include",
      }),
      onRequest: (kind) => {
        this.lastRequest = kind;
      },
    });

    this.chat = new AgentChat({
      id: chatId,
      messages: seedMessages,
      generateId: () => createId(),
      transport: dev ? new AgentDevtoolsSeamTransport(this.#transport) : this.#transport,
      sink: this.live,
      onData: (part) => {
        const cursor = Schema.decodeUnknownOption(StreamCursorPart)(part);

        if (Option.isSome(cursor)) this.live.cursor(cursor.value.data);
      },
      onError: (error) => {
        if (this.#disposed && error.name === "AbortError") return;

        captureException(error);
      },
    });
  }

  matches(id: string | undefined) {
    return id !== undefined && (id === this.routeId || id === this.createdConversationId);
  }

  dispose = () => {
    if (this.#disposed) return;

    this.#disposed = true;
    this.#transport.dispose();
    void this.chat.stop();
    this.live.release();
  };

  stopReading = () => {
    const stopped = this.chat.stop();
    this.#transport.stop();
    return stopped;
  };

  attachToStream = () => {
    if (this.#disposed || this.isAttachedToStream) return;

    if (this.chat.status === "error") this.chat.clearError();

    this.#resumeQuery = this.waitForOwnStream ? OWN_STREAM_QUERY : this.#prepareResume();
    this.isAttachedToStream = true;
    void this.chat.resumeStream().finally(() => {
      this.isAttachedToStream = false;
      this.waitForOwnStream = false;
    });
  };

  #prepareResume() {
    const seed = this.#deps.resumeSeed();
    const target = this.#deps.resumeTarget();

    if (seed !== undefined) this.chat.messages = seed;
    if (target === undefined) return "";

    const { messageId, persisted } = target;

    this.live.setPersisted(messageId, persisted);

    return `?${new URLSearchParams({ message: messageId, step: String(persisted.persistedSteps) })}`;
  }

  retryTransport = () => {
    if (this.#disposed) return;

    this.chat.clearError();
    this.reconnects = { streamId: "", attempts: 0 };

    if (this.#deps.ongoingStreamId() !== null) {
      this.attachToStream();
      return;
    }

    const trailing = this.chat.messages.at(-1);

    if (trailing?.role !== "assistant") {
      this.attachToStream();
      return;
    }
    if (this.#deps.trailingReplyLanded()) return;

    this.#deps.continueReply(trailing.id);
  };

  dismissTransportError = () => {
    if (this.#disposed) return;

    this.chat.clearError();
    this.sendRejection = undefined;
  };

  handleConversationCreated = (id: string) => {
    this.createdConversationId = id;
  };

  handleConversationCreateFailed = () => {
    this.createdConversationId = undefined;
  };

  handleGenerationQueued = () => {
    if (this.#disposed) return;

    this.sendRejection = undefined;
    this.waitForOwnStream = true;
    this.attachToStream();
  };

  handleGenerationRejected = (error: unknown) => {
    captureException(error);
    this.sendRejection = {
      kind: "internal",
      phase: "failed",
      provider: null,
      title: m.errors_agent_send_rejected_title(),
      detail: m.errors_agent_send_rejected_detail({ noun: useAgentNoun().lower }),
      retryable: false,
    };
  };

  setModelOverrides = (
    modelId: string,
    modelVendor: ModelVendor,
    modelReasoningEffort: ReasoningEffort | undefined,
  ) => {
    this.modelIdOverride = modelId;
    this.modelVendorOverride = modelVendor;
    this.modelReasoningEffortOverride = modelReasoningEffort;
    this.hasModelReasoningEffortOverride = true;
  };

  setAgentOverride = (conversationType: ConversationType) => {
    this.agentOverride = conversationType;
  };
}
