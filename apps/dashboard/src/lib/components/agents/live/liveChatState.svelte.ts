import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatState, ChatStatus } from "ai";
import type { LiveSink } from "./types";

interface LiveChatStateOptions {
  messages: AgentUIMessage[];
  sink: LiveSink;
}

export class LiveChatState implements ChatState<AgentUIMessage> {
  error = $state<Error | undefined>();
  #status = $state<ChatStatus>("ready");
  #messages: AgentUIMessage[];
  readonly #sink: LiveSink;

  constructor({ messages, sink }: LiveChatStateOptions) {
    this.#messages = [...messages];
    this.#sink = sink;
  }

  get messages() {
    return this.#messages;
  }

  set messages(messages: AgentUIMessage[]) {
    this.#messages = [...messages];
    this.#sink.schedule(this.#messages, this);
  }

  get status() {
    return this.#status;
  }

  set status(status: ChatStatus) {
    if (status !== this.#status) this.#sink.flush(this.#messages, this);

    this.#status = status;
  }

  pushMessage = (message: AgentUIMessage) => {
    this.#messages.push(message);
    this.#sink.schedule(this.#messages, this);
  };

  popMessage = () => {
    this.#messages.pop();
    this.#sink.schedule(this.#messages, this);
  };

  replaceMessage = (index: number, message: AgentUIMessage) => {
    this.#messages[index] = message;
    this.#sink.schedule(this.#messages, this);
  };

  snapshot = <T>(thing: T) => structuredClone(thing);
}
