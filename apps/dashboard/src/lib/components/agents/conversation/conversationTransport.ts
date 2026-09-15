import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatTransport } from "ai";
import { DefaultChatTransport } from "ai";

type TransportOptions = NonNullable<
  ConstructorParameters<typeof DefaultChatTransport<AgentUIMessage>>[0]
>;

export class ConversationTransport implements ChatTransport<AgentUIMessage> {
  readonly #options: TransportOptions;
  #controller = new AbortController();
  #disposed = false;

  constructor(options: TransportOptions) {
    this.#options = options;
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
    return this.#transport(this.#controller.signal).sendMessages(options);
  }

  async reconnectToStream(
    options: Parameters<ChatTransport<AgentUIMessage>["reconnectToStream"]>[0],
  ) {
    const { signal } = this.#controller;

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
