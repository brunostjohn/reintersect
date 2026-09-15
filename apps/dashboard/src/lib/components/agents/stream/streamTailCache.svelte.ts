import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatStatus } from "ai";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { selectStreamTailMessage } from "$lib/components/agents/model";

export const STREAM_TAIL_CACHE_LIMIT = 8;

interface StreamTailEntry {
  streamId: string;
  message: AgentUIMessage;
}

interface StreamTailWriteOptions {
  conversationId: string;
  streamId: string;
  message: AgentUIMessage;
}

class StreamTailCache {
  readonly #entries = new SvelteMap<string, StreamTailEntry>();

  read(conversationId: string | undefined, ongoingStreamId: string | null) {
    if (conversationId === undefined || ongoingStreamId === null) return undefined;

    const entry = this.#entries.get(conversationId);

    return entry?.streamId === ongoingStreamId ? entry.message : undefined;
  }

  write({ conversationId, streamId, message }: StreamTailWriteOptions) {
    const existing = untrack(() => this.#entries.get(conversationId));
    const regressed =
      existing?.streamId === streamId &&
      Object.is(
        selectStreamTailMessage({ live: message, cached: existing.message }),
        existing.message,
      );

    if (regressed) return;

    untrack(() => {
      this.#entries.delete(conversationId);
      this.#entries.set(conversationId, { streamId, message });

      while (this.#entries.size > STREAM_TAIL_CACHE_LIMIT) {
        const oldest = this.#entries.keys().next().value;

        if (oldest === undefined) return;

        this.#entries.delete(oldest);
      }
    });
  }

  drop(conversationId: string) {
    this.#entries.delete(conversationId);
  }
}

export const streamTailCache = new StreamTailCache();

interface StreamTailChat {
  status: ChatStatus;
  messages: AgentUIMessage[];
}

interface StreamTailRecorderInputs {
  conversationId: string | undefined;
  streamId: string | null | undefined;
  chat: StreamTailChat | undefined;
}

export const useStreamTailRecorder = (inputs: () => StreamTailRecorderInputs) => {
  $effect(() => {
    const { conversationId, streamId, chat } = inputs();

    if (conversationId === undefined || streamId === undefined) return;

    if (streamId === null) {
      untrack(() => streamTailCache.drop(conversationId));
      return;
    }

    if (chat === undefined || chat.status !== "streaming") return;

    const last = chat.messages[chat.messages.length - 1];

    if (last?.role !== "assistant") return;

    streamTailCache.write({ conversationId, streamId, message: last });
  });
};
