import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { Chat } from "@ai-sdk/svelte";
import { createId } from "@paralleldrive/cuid2";
import { captureException } from "@sentry/sveltekit";
import { DefaultChatTransport } from "ai";
import { untrack } from "svelte";
import {
  RECONNECT_BACKOFF_STEP_MS,
  RECONNECT_MAX_ATTEMPTS,
  RECONNECT_SETTLE_DELAY_MS,
} from "$lib/components/agents/conversation/conversationReconnect.svelte";
import { AgentDevtoolsSeamTransport } from "$lib/components/agents/devtools";
import { API_URL } from "$lib/constants";
import { dev } from "$lib/utils";

interface RunStreamWatcherOptions {
  conversationId: string;
  seed: AgentUIMessage | undefined;
}

export class RunStreamWatcher {
  readonly chat: Chat<AgentUIMessage>;
  #attached = $state(false);
  #disposed = false;

  constructor({ conversationId, seed }: RunStreamWatcherOptions) {
    const serverTransport = new DefaultChatTransport<AgentUIMessage>({
      api: `${API_URL}/chat`,
      credentials: "include",
      prepareReconnectToStreamRequest: ({ id }) => ({
        api: `${API_URL}/chat/stream/${id}`,
        credentials: "include",
      }),
    });

    this.chat = new Chat<AgentUIMessage>({
      id: conversationId,
      messages: seed === undefined ? [] : [seed],
      generateId: () => createId(),
      transport: dev ? new AgentDevtoolsSeamTransport(serverTransport) : serverTransport,
      onError: (error) => {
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

  dispose = () => {
    this.#disposed = true;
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
  #attempts = $state(0);

  constructor({ conversationId, ongoingStreamId, seed }: RunStreamWatchInputs) {
    $effect(() => {
      const id = conversationId();

      if (ongoingStreamId() === null) return;

      const watcher = new RunStreamWatcher({ conversationId: id, seed: untrack(seed) });

      this.#watcher = watcher;
      this.#attempts = 0;
      watcher.attach();

      return () => {
        watcher.dispose();
        this.#watcher = undefined;
      };
    });

    $effect(() => {
      const watcher = this.#watcher;
      const attempts = this.#attempts;

      if (watcher === undefined || ongoingStreamId() === null) return;
      if (!watcher.idle || watcher.attached || attempts >= RECONNECT_MAX_ATTEMPTS) return;

      const timer = setTimeout(
        () => {
          this.#attempts = attempts + 1;
          watcher.attach();
        },
        RECONNECT_SETTLE_DELAY_MS + attempts * RECONNECT_BACKOFF_STEP_MS,
      );

      return () => clearTimeout(timer);
    });
  }

  get chat() {
    return this.#watcher?.chat;
  }

  get message() {
    return this.#watcher?.message;
  }

  get attempts() {
    return this.#attempts;
  }
}

export const useRunStreamWatch = (inputs: RunStreamWatchInputs) => new RunStreamWatch(inputs);
