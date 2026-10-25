import type { JSONContent } from "@tiptap/core";
import type { CallChatAuthor, CallChatMessage } from "$lib/components/calls/types";
import type { CallNamePerspective, CallRoomApi } from "./types";
import { CallChatMessageInvalidReason } from "@reintersect/effect/errors";
import { Option, Schema } from "effect";
import { type CallChatAction, reduceCallChat } from "./callChat";
import { NO_PERSPECTIVE, perspectiveName } from "./participantView";
import {
  CHAT_REACTION_TOPIC,
  CHAT_TOPIC,
  decodeChatPayload,
  decodeChatReactionPayload,
} from "./roomSignals";

interface CallChatStoreOptions {
  readonly api: CallRoomApi;
  readonly author: () => CallChatAuthor;
  readonly identity: () => string;
  readonly now: () => number;
  readonly perspective?: () => CallNamePerspective;
}

const ChatRefusal = Schema.Struct({
  _tag: Schema.Literal("CallApiError"),
  failure: Schema.Struct({
    kind: Schema.Literal("chatRefused"),
    reason: CallChatMessageInvalidReason,
  }),
});

const decodeChatRefusal = Schema.decodeUnknownOption(ChatRefusal);

const refusedReasonOf = (error: unknown) =>
  Option.getOrUndefined(Option.map(decodeChatRefusal(error), ({ failure }) => failure.reason));

export class CallChatStore {
  readonly #options: CallChatStoreOptions;
  #messages = $state.raw<readonly CallChatMessage[]>([]);
  #sequence = 0;

  readonly #named = $derived.by(() => {
    const perspective = this.#options.perspective?.() ?? NO_PERSPECTIVE;

    return this.#messages.map((message) => ({
      ...message,
      name: perspectiveName({
        kind: message.kind,
        name: message.name,
        workspaceName: message.workspaceName,
        perspective,
      }),
    }));
  });

  constructor(options: CallChatStoreOptions) {
    this.#options = options;
  }

  get messages() {
    return this.#named;
  }

  receive(payload: Uint8Array, topic: string | undefined) {
    if (topic === CHAT_TOPIC) {
      const message = decodeChatPayload(payload);

      if (message !== null) this.#dispatch({ type: "received", message });
    }

    if (topic === CHAT_REACTION_TOPIC) {
      const change = decodeChatReactionPayload(payload);

      if (change !== null) this.#dispatch({ type: "reaction_changed", change });
    }
  }

  async loadHistory() {
    const messages = await this.#options.api.loadChatHistory().catch(() => []);

    this.#dispatch({ type: "history", messages });
  }

  send(body: JSONContent) {
    this.#sequence += 1;
    const tempId = `pending:${this.#sequence}`;
    const author = this.#options.author();

    this.#dispatch({
      type: "sent_optimistic",
      message: { id: tempId, ...author, body, createdAt: this.#options.now(), reactions: [] },
    });

    return this.#deliver(tempId, body);
  }

  async retry(id: string) {
    const message = this.#messages.find((candidate) => candidate.id === id);

    if (message === undefined || message.failed !== true) return;

    this.#dispatch({ type: "retried", tempId: id });
    await this.#deliver(id, message.body);
  }

  async react(messageId: string, emoji: string) {
    const toggle = {
      type: "reaction_toggled",
      messageId,
      identity: this.#options.identity(),
      emoji,
    } as const;

    this.#dispatch(toggle);

    try {
      const reactions = await this.#options.api.reactChat(messageId, emoji);
      this.#dispatch({ type: "reactions_settled", messageId, reactions });
    } catch {
      this.#dispatch(toggle);
    }
  }

  async #deliver(tempId: string, body: JSONContent) {
    try {
      const message = await this.#options.api.sendChat(body);
      this.#dispatch({ type: "confirmed", tempId, message });

      return true;
    } catch (error) {
      this.#dispatch({ type: "failed", tempId, refusedReason: refusedReasonOf(error) });

      return false;
    }
  }

  #dispatch(action: CallChatAction) {
    this.#messages = reduceCallChat(this.#messages, action);
  }
}
