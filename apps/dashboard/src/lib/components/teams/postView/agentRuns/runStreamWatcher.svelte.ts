import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { Chat } from "@ai-sdk/svelte";
import { createId } from "@paralleldrive/cuid2";
import { captureException } from "@sentry/sveltekit";
import { untrack } from "svelte";
import { ConversationTransport } from "$lib/components/agents/conversation/conversationTransport";
import { AgentDevtoolsSeamTransport } from "$lib/components/agents/devtools";
import { selectStreamTailMessage } from "$lib/components/agents/model";
import {
  type ReconnectAttemptRecord,
  StreamReconnectScheduler,
  streamTailCache,
  useStreamTailRecorder,
} from "$lib/components/agents/stream";
import { API_URL } from "$lib/constants";
import { dev } from "$lib/utils";

interface RunStreamWatcherOptions {
  conversationId: string;
  seed: AgentUIMessage | undefined;
}

export class RunStreamWatcher {
  readonly chat: Chat<AgentUIMessage>;
  readonly #transport: ConversationTransport;
  #attached = $state(false);
  #disposed = false;

  constructor({ conversationId, seed }: RunStreamWatcherOptions) {
    this.#transport = new ConversationTransport({
      api: `${API_URL}/chat`,
      credentials: "include",
      prepareReconnectToStreamRequest: ({ id }) => ({
        api: `${API_URL}/chat/stream/${id}`,
        credentials: "include",
      }),
    });

    this.chat = new Chat<AgentUIMessage>({
      id: conversationId,
      messages: seed === undefined ? [] : [{ ...seed, parts: [] }],
      generateId: () => createId(),
      transport: dev ? new AgentDevtoolsSeamTransport(this.#transport) : this.#transport,
      onError: (error) => {
        if (this.#disposed && error.name === "AbortError") return;

        captureException(error);
      },
    }) as Chat<AgentUIMessage>;
  }

  get message() {
    const last = this.chat.messages.at(-1);

    return last?.role === "assistant" ? last : undefined;
  }

  get idle() {
    return this.chat.status === "ready" || this.chat.status === "error";
  }

  get attached() {
    return this.#attached;
  }

  attach = () => {
    if (this.#disposed || this.#attached) return;

    this.#attached = true;
    void this.chat.resumeStream().finally(() => {
      this.#attached = false;
    });
  };

  stopReading = () => {
    const stopped = this.chat.stop();
    this.#transport.stop();
    return stopped;
  };

  dispose = () => {
    if (this.#disposed) return;

    this.#disposed = true;
    this.#transport.dispose();
    void this.chat.stop();
  };
}

export interface RunStreamWatchInputs {
  conversationId: () => string;
  ongoingStreamId: () => string | null;
  seed: () => AgentUIMessage | undefined;
}

export class RunStreamWatch {
  #watcher = $state.raw<RunStreamWatcher | undefined>();
  #attempts = $state<ReconnectAttemptRecord>({ streamId: "", attempts: 0 });
  readonly #inputs: RunStreamWatchInputs;
  readonly #attemptsForStream;

  constructor(inputs: RunStreamWatchInputs) {
    const { conversationId, ongoingStreamId, seed } = inputs;

    this.#inputs = inputs;
    this.#attemptsForStream = $derived(
      this.#attempts.streamId === ongoingStreamId() ? this.#attempts.attempts : 0,
    );

    $effect(() => {
      const id = conversationId();

      if (ongoingStreamId() === null) return;

      const watcher = new RunStreamWatcher({ conversationId: id, seed: untrack(seed) });

      this.#watcher = watcher;

      return () => {
        watcher.dispose();
        this.#watcher = undefined;
      };
    });

    new StreamReconnectScheduler({
      streamId: ongoingStreamId,
      attempts: () => this.#attemptsForStream,
      isChatIdle: () => this.#watcher?.idle ?? false,
      isAttached: () => this.#watcher?.attached ?? false,
      isSuspended: () => this.#watcher === undefined,
      recordAttempt: (record) => {
        this.#attempts = record;
      },
      attach: () => this.#watcher?.attach(),
    });

    useStreamTailRecorder(() => ({
      conversationId: conversationId(),
      streamId: ongoingStreamId(),
      chat: this.#watcher?.chat,
    }));
  }

  stopReading = async () => this.#watcher?.stopReading();

  get chat() {
    return this.#watcher?.chat;
  }

  get message() {
    return selectStreamTailMessage({
      live: this.#watcher?.message,
      cached: streamTailCache.read(this.#inputs.conversationId(), this.#inputs.ongoingStreamId()),
    });
  }

  get attempts() {
    return this.#attemptsForStream;
  }
}

export const useRunStreamWatch = (inputs: RunStreamWatchInputs) => new RunStreamWatch(inputs);
