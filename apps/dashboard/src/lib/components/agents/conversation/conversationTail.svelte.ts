import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationSession } from "./conversationSession.svelte";
import { chatOverridesByMessageId } from "$lib/components/agents/model";
import {
  isAwaitingUserResponse,
  lastMessageIdWithRole,
  mergeNewestMessages,
  newestRenderedMessage,
  shouldRenderLastFromChat,
  shouldRenderPenultimateFromChat,
} from "./tailSelection";

interface ConversationTailInputs {
  session: () => ConversationSession;
  uiMessages: () => readonly AgentUIMessage[];
}

export class ConversationTail {
  readonly #lastChatMessage;
  readonly #renderLastMessageFromChat;
  readonly #penultimateChatMessage;
  readonly #renderPenultimateFromChat;
  readonly #tailRows;
  readonly #chatRendered;
  readonly #newestMessages;
  readonly #lastUserMessageId;
  readonly #lastAssistantMessageId;
  readonly #lastRenderedMessage;
  readonly #isAwaitingUser;

  constructor({ session, uiMessages }: ConversationTailInputs) {
    this.#lastChatMessage = $derived(session().chat.messages[session().chat.messages.length - 1]);

    this.#renderLastMessageFromChat = $derived(
      shouldRenderLastFromChat({
        lastChatMessage: this.#lastChatMessage,
        chatStatus: session().chat.status,
        uiMessages: uiMessages(),
      }),
    );

    this.#penultimateChatMessage = $derived(
      session().chat.messages[session().chat.messages.length - 2],
    );

    this.#renderPenultimateFromChat = $derived(
      shouldRenderPenultimateFromChat({
        renderLastFromChat: this.#renderLastMessageFromChat,
        penultimateChatMessage: this.#penultimateChatMessage,
        uiMessages: uiMessages(),
      }),
    );

    this.#tailRows = $derived([
      ...(this.#renderPenultimateFromChat
        ? [session().tailEvents.event(this.#penultimateChatMessage)]
        : []),
      ...(this.#renderLastMessageFromChat
        ? [session().tailEvents.event(this.#lastChatMessage)]
        : []),
    ]);

    this.#chatRendered = $derived(chatOverridesByMessageId(this.#tailRows));
    this.#newestMessages = $derived(
      mergeNewestMessages({ uiMessages: uiMessages(), chatRendered: this.#chatRendered }),
    );
    this.#lastUserMessageId = $derived(
      lastMessageIdWithRole({ messages: this.#newestMessages, role: "user" }),
    );
    this.#lastAssistantMessageId = $derived(
      lastMessageIdWithRole({ messages: this.#newestMessages, role: "assistant" }),
    );

    this.#lastRenderedMessage = $derived(newestRenderedMessage(this.#newestMessages));
    this.#isAwaitingUser = $derived(isAwaitingUserResponse(this.#lastRenderedMessage));
  }

  get lastChatMessage() {
    return this.#lastChatMessage;
  }

  get renderLastMessageFromChat() {
    return this.#renderLastMessageFromChat;
  }

  get tailRows() {
    return this.#tailRows;
  }

  get lastUserMessageId() {
    return this.#lastUserMessageId;
  }

  get lastAssistantMessageId() {
    return this.#lastAssistantMessageId;
  }

  get lastRenderedMessage() {
    return this.#lastRenderedMessage;
  }

  get isAwaitingUser() {
    return this.#isAwaitingUser;
  }
}
