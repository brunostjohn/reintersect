import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Chat } from "@ai-sdk/svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { AgentDevtoolsSeamTransport } from "$lib/components/agents/devtools";
import { AgentTailEvents } from "$lib/components/agents/model";
import { API_URL } from "$lib/constants";
import { useAgentNoun } from "$lib/preferences/agentNoun.svelte";
import { dev } from "$lib/utils";
import { type ConversationRequestKind, ConversationTransport } from "./conversationTransport";

type ModelVendor = (typeof ModelProviderSchema)["Type"];

export interface ConversationSessionDeps {
  modelId: () => string | null | undefined;
  modelVendor: () => ModelVendor | null | undefined;
  modelReasoningEffort: () => ReasoningEffort | undefined;
  analyticsSessionId: () => string | undefined;
  resumeSeed: () => AgentUIMessage[] | undefined;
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
  readonly chat: Chat<AgentUIMessage>;
  readonly tailEvents = new AgentTailEvents();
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
  readonly #deps: ConversationSessionDeps;
  readonly #transport: ConversationTransport;
  #disposed = false;

  constructor({ id, resetToken, seedMessages, deps }: ConversationSessionOptions) {
    this.#deps = deps;
    this.routeId = id;
    this.resetToken = resetToken;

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
        api: `${API_URL}/chat/stream/${requestId}${this.waitForOwnStream ? "?wait=1" : ""}`,
        credentials: "include",
      }),
      onRequest: (kind) => {
        this.lastRequest = kind;
      },
    });

    this.chat = new Chat<AgentUIMessage>({
      id,
      messages: seedMessages,
      generateId: () => createId(),
      transport: dev ? new AgentDevtoolsSeamTransport(this.#transport) : this.#transport,
      onError: (error) => {
        if (this.#disposed && error.name === "AbortError") return;

        captureException(error);
      },
    }) as Chat<AgentUIMessage>;
  }

  matches(id: string | undefined) {
    return id !== undefined && (id === this.routeId || id === this.createdConversationId);
  }

  dispose = () => {
    if (this.#disposed) return;

    this.#disposed = true;
    this.#transport.dispose();
    void this.chat.stop();
  };

  stopReading = () => {
    const stopped = this.chat.stop();
    this.#transport.stop();
    return stopped;
  };

  attachToStream = () => {
    if (this.#disposed || this.isAttachedToStream) return;

    if (this.chat.status === "error") this.chat.clearError();

    const seed = this.waitForOwnStream ? undefined : this.#deps.resumeSeed();

    if (seed !== undefined) this.chat.messages = seed;

    this.isAttachedToStream = true;
    void this.chat.resumeStream().finally(() => {
      this.isAttachedToStream = false;
      this.waitForOwnStream = false;
    });
  };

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
}
