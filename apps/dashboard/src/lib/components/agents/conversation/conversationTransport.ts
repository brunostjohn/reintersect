import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatTransport } from "ai";
import { DefaultChatTransport } from "ai";

type TransportOptions = NonNullable<
  ConstructorParameters<typeof DefaultChatTransport<AgentUIMessage>>[0]
>;

export type ConversationRequestKind = "send" | "resume";

interface ConversationTransportOptions extends TransportOptions {
  onRequest?: (kind: ConversationRequestKind) => void;
}

export class ConversationTransport implements ChatTransport<AgentUIMessage> {
  readonly #options: TransportOptions;
  readonly #onRequest: ConversationTransportOptions["onRequest"];
  #controller = new AbortController();
  #disposed = false;

  constructor({ onRequest, ...options }: ConversationTransportOptions) {
    this.#options = options;
    this.#onRequest = onRequest;
  }

  #transport(signal: AbortSignal) {
    return new DefaultChatTransport<AgentUIMessage>({
      ...this.#options,
      fetch: Object.assign(
        (
          input: Parameters<typeof globalThis.fetch>[0],
          init?: Parameters<typeof globalThis.fetch>[1],
        ) =>
          globalThis.fetch(input, {
            ...init,
            signal: AbortSignal.any(init?.signal ? [signal, init.signal] : [signal]),
          }),
        { preconnect: globalThis.fetch.preconnect },
      ),
    });
  }

  sendMessages(options: Parameters<ChatTransport<AgentUIMessage>["sendMessages"]>[0]) {
    this.#onRequest?.("send");

    return this.#transport(this.#controller.signal).sendMessages(options);
  }

  async reconnectToStream(
    options: Parameters<ChatTransport<AgentUIMessage>["reconnectToStream"]>[0],
  ) {
    const { signal } = this.#controller;

    this.#onRequest?.("resume");

    try {
      return await this.#transport(signal).reconnectToStream(options);
    } catch (error) {
      if (
        signal.aborted &&
        (error instanceof Error || error instanceof DOMException) &&
        error.name === "AbortError"
      )
        return null;

      throw error;
    }
  }

  stop() {
    this.#controller.abort();
    if (!this.#disposed) this.#controller = new AbortController();
  }

  dispose() {
    this.#disposed = true;
    this.stop();
  }
}
