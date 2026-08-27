import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatTransport, UIMessageChunk } from "ai";
import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";

type SendOptions = Parameters<ChatTransport<AgentUIMessage>["sendMessages"]>[0];
type ReconnectOptions = Parameters<ChatTransport<AgentUIMessage>["reconnectToStream"]>[0];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const bodyAssistantMessageId = (body: unknown) =>
  typeof body === "object" &&
  body !== null &&
  "assistantMessageId" in body &&
  typeof body.assistantMessageId === "string"
    ? body.assistantMessageId
    : undefined;

interface InstrumentOptions {
  assistantMessageId: string | undefined;
  scripted: boolean;
}

const instrument = (
  stream: ReadableStream<UIMessageChunk>,
  { assistantMessageId, scripted }: InstrumentOptions,
) => {
  const progress = { seen: 0 };

  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      async transform(chunk, controller) {
        const cutAfter = agentChatDevTools.cutAfterChunks;

        if (cutAfter !== null && progress.seen >= cutAfter) {
          controller.error(new Error("Stream cut by agent devtools"));
          return;
        }

        progress.seen += 1;

        const delay = agentChatDevTools.chunkDelayMs;

        if (!scripted && delay !== null && delay > 0) await sleep(delay);

        const rewritten =
          assistantMessageId !== undefined && chunk.type === "start"
            ? { ...chunk, messageId: assistantMessageId }
            : chunk;

        agentChatDevTools.recordChunk(rewritten);
        controller.enqueue(rewritten);
      },
    }),
  );
};

export class DevToolsChatTransport implements ChatTransport<AgentUIMessage> {
  readonly #inner: ChatTransport<AgentUIMessage>;

  constructor(inner: ChatTransport<AgentUIMessage>) {
    this.#inner = inner;
  }

  async sendMessages(options: SendOptions) {
    const { scripted } = agentChatDevTools;
    const assistantMessageId = bodyAssistantMessageId(options.body);

    if (scripted === null) {
      const stream = await this.#inner.sendMessages(options);

      return instrument(stream, { assistantMessageId: undefined, scripted: false });
    }

    const aligned = scripted.align(options.messages) ?? options.messages;
    const stream = await scripted.transport.sendMessages({
      ...options,
      messages: [...aligned],
    });

    return instrument(stream, { assistantMessageId, scripted: true });
  }

  reconnectToStream(options: ReconnectOptions) {
    if (agentChatDevTools.scripted !== null) return Promise.resolve(null);

    return this.#inner.reconnectToStream(options);
  }
}
